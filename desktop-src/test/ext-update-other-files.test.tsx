// A browser that reports the version number the plugin ships with other files (another stamp, or none) is not
// "older", and its extension offers no Update button (the popup compares numbers only). For that case only:
//   - the Devices list line says it does not run the files Hermes ships, with no "older" and no version as new;
//   - the strip says the same, never sends the person to the extension's popup, and its button opens the update dialog;
//   - the dialog's steps stay as they are (Hermes updates the files, press Reload).
// A browser with an older number keeps today's texts and flow.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Device, ExtensionBrowser, ExtensionSetupStatus, StatusResponse, Tab, TabRules } from '../../shared/api-types'
import { PLUGIN_ID } from '../../shared/ids'
import { DevicesSection } from '../dialogs/onboarding/devices'
import { setPluginContext } from '../lib/ctx'
import { $dialogStack } from '../lib/dialogs'
import { $extUpdateDialog, $extUpdateRun, otherFiles, RELOAD_POLL_MS } from '../lib/ext-update'
import { $windowVisible } from '../lib/status'
import enOnboarding from '../locales/en/onboarding.json'
import ptOnboarding from '../locales/pt-BR/onboarding.json'
import { textOf } from './fake-rest'
import { registerLocales } from './locales'
import { click, flush, render, until } from './render'
import { createMockCtx, sdkMock } from './sdk-mock'

const L = (key: string, vars?: Record<string, string | number>) => textOf(enOnboarding, key, vars)
const P = (key: string, vars?: Record<string, string | number>) => textOf(ptOnboarding, key, vars)

const NOW_S = 1_762_700_000
const SAME = '0.2.1'
const OLDER = '0.2.0'
const SHIPPED = 'c0ffee00'.repeat(8)
const OTHER = '5eed'.repeat(16)
const PATH = '/home-folder/ana/HermesTube Extension'
const CHROME: ExtensionBrowser = { key: 'chrome', name: 'Google Chrome', extensions_url: 'chrome://extensions/', sandbox: null, app_id: null, folder_visible: true }
const SETUP: ExtensionSetupStatus = { state: 'update_available', path: PATH, bundled_version: SAME, bundled_build: SHIPPED, installed_version: SAME, platform: 'macos', browsers: [CHROME] }
const NAME = 'Chrome — macOS'
/** Words that call the browser older or send the person to the extension's own Update. */
const WRONG_EN = [/\bolder\b/i, /is ready/, L('update_banner.self'), L('update_banner.other_way')]
const WRONG_PT = [/mais antiga/, /está pronta/, P('update_banner.self'), P('update_banner.other_way')]

function expectNone(text: string | null | undefined, wrong: ReadonlyArray<string | RegExp>) {
  for (const w of wrong) {
    if (typeof w === 'string') expect(text ?? '').not.toContain(w)
    else expect(text ?? '').not.toMatch(w)
  }
}

function device(version: string, build: string | null): Device {
  return { id: 'd1', name: NAME, created_at: NOW_S - 3 * 86_400, last_seen: NOW_S - 30, revoked_at: null, origin: null, ext_version: version, ext_build: build }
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

function backend(browser: Device) {
  const routes: Record<string, unknown> = {
    'GET /tabs': { items: TABS },
    'GET /status': serverStatus(),
    'GET /feed': { items: [], next_cursor: null, counts: { total: 0, new: 0 } },
    'GET /devices': { items: [browser] },
    'GET /extension/setup': SETUP,
    'GET /playlists': { items: [] },
    'GET /demo': { loaded: false }
  }
  sdkMock.restHandler = (path, opts) => {
    const key = `${String(opts?.method ?? 'GET').toUpperCase()} ${path.split('?')[0]}`
    if (!(key in routes)) return { ok: false, error: { code: 'not_found', message: `no route ${key}` } }
    return Promise.resolve({ ok: true, data: structuredClone(routes[key]) })
  }
}

const $ = (root: ParentNode, sel: string) => root.querySelector<HTMLElement>(sel)
const answered = (key: string) => sdkMock.restCalls.some((c) => `${String(c.opts?.method ?? 'GET').toUpperCase()} ${c.path.split('?')[0]}` === key)
const posts = () => sdkMock.restCalls.filter((c) => String(c.opts?.method ?? 'GET') === 'POST')
const strip = (root: ParentNode) => $(root, '[data-part="ext-update"]')
const stripAction = (root: ParentNode) => strip(root)?.querySelector<HTMLElement>('[data-part="banner-action"]') ?? null
const dialog = (root: ParentNode) => $(root, '[data-part="ext-update-dialog"]')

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
  sdkMock.locale.set('en')
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

async function devicesLine(browser: Device) {
  backend(browser)
  const view = render(<DevicesSection />)
  await until(() => $(view.container, '[data-part="device-row"]'))
  await until(() => answered('GET /extension/setup'))
  await until(() => $(view.container, '[data-part="device-outdated"]'))
  return $(view.container, '[data-part="device-row"][data-id="d1"] [data-part="device-outdated"]')?.textContent ?? ''
}

async function home(browser: Device) {
  backend(browser)
  const { HomePage } = await import('../pages/home')
  const view = render(<HomePage />)
  await until(() => stripAction(view.container))
  return view
}

const SAME_NUMBER: ReadonlyArray<[string, string | null]> = [
  ['same number, other files', OTHER],
  ['same number, no stamp', null]
]

describe('same number as the plugin ships, other files', () => {
  for (const [label, stamp] of SAME_NUMBER) {
    it(`${label}: the Devices list says it does not run the files Hermes ships`, async () => {
      const line = await devicesLine(device(SAME, stamp))
      expect(line).toContain(L('devices.other_files'))
      expect(line).not.toContain(SAME)
      expectNone(line, WRONG_EN)
    })

    it(`${label}: the strip says the same, its button opens the update dialog, no text sends to the popup`, async () => {
      const view = await home(device(SAME, stamp))
      expect(strip(view.container)?.getAttribute('data-phase')).toBe('offer')
      const text = strip(view.container)?.textContent ?? ''
      expect(text).toContain(L('update_banner.offer_files', { name: NAME }))
      expect(text).not.toContain(SAME)
      expectNone(text, WRONG_EN)
      expect(stripAction(view.container)?.textContent).toBe(L('pair.setup.update_action'))
      click(stripAction(view.container))
      await until(() => dialog(view.container)?.querySelector('[data-part="ext-update-go"]'))
      const box = dialog(view.container)!
      expect(box.getAttribute('data-phase')).toBe('offer')
      expect(box.textContent).toContain(L('update_banner.offer_files', { name: NAME }))
      expectNone(box.textContent, WRONG_EN)
      // the steps as they are: Hermes updates the files, then Reload
      expect(box.querySelector('[data-part="steps"] li[data-step="files"]')?.textContent).toContain(L('pair.setup.step_update', { version: SAME }))
      expect(box.querySelector('[data-part="steps"] li[data-step="reload"]')?.textContent).toContain(L('pair.setup.step_reload', { browser: 'Google Chrome' }))
      expect(box.querySelector('[data-part="ext-update-go"]')?.textContent).toContain(L('pair.setup.update_open', { browser: 'Google Chrome' }))
      expect(posts()).toEqual([])
    })
  }

  it('PT-BR: the list and the strip', async () => {
    sdkMock.locale.set('pt-BR')
    const line = await devicesLine(device(SAME, OTHER))
    expect(line).toContain(P('devices.other_files'))
    expectNone(line, WRONG_PT)
    const view = await home(device(SAME, OTHER))
    const text = strip(view.container)?.textContent ?? ''
    expect(text).toContain(P('update_banner.offer_files', { name: NAME }))
    expectNone(text, WRONG_PT)
    expect(stripAction(view.container)?.textContent).toBe(P('pair.setup.update_action'))
  })

  it('the rule: only the same number with other files; an older number and the shipped files are not this case', () => {
    const shipped = { version: SAME, build: SHIPPED }
    expect(otherFiles(device(SAME, OTHER), shipped)).toBe(true)
    expect(otherFiles(device(SAME, null), shipped)).toBe(true)
    expect(otherFiles(device(SAME, SHIPPED), shipped)).toBe(false)
    expect(otherFiles(device(OLDER, OTHER), shipped)).toBe(false)
    expect(otherFiles(device(OLDER, null), shipped)).toBe(false)
    expect(otherFiles(device('0.3.0', OTHER), shipped)).toBe(false)
    // an older plugin that answers no stamp: by number only, nothing to say
    expect(otherFiles(device(SAME, OTHER), { version: SAME, build: null })).toBe(false)
  })
})

describe('same number, other files: after the update nothing says the version changed', () => {
  it('the step and the end say Hermes updated the files, never "to version" of the number the browser already had', async () => {
    const browser = device(SAME, OTHER)
    backend(browser)
    const routes = { devices: [browser] }
    const base = sdkMock.restHandler!
    sdkMock.restHandler = (path, opts) => {
      const key = `${String(opts?.method ?? 'GET').toUpperCase()} ${path.split('?')[0]}`
      if (key === 'GET /devices') return Promise.resolve({ ok: true, data: { items: structuredClone(routes.devices) } })
      if (key === 'POST /extension/setup')
        return Promise.resolve({
          ok: true,
          data: { state: 'installed', action: 'updated', path: PATH, version: SAME, build: SHIPPED, opened: true, open_problem: null, platform: 'macos', browser: CHROME }
        })
      return base(path, opts)
    }
    const { HomePage } = await import('../pages/home')
    const view = render(<HomePage />)
    await until(() => stripAction(view.container))
    click(stripAction(view.container))
    await until(() => dialog(view.container)?.querySelector('[data-part="ext-update-go"]'))
    click(dialog(view.container)!.querySelector<HTMLElement>('[data-part="ext-update-go"]'))
    await until(() => dialog(view.container)?.getAttribute('data-phase') === 'reload')
    const step = dialog(view.container)!.querySelector('[data-part="steps"] li[data-step="files"]')?.textContent ?? ''
    expect(step).toContain(L('pair.setup.step_restored', { version: SAME }))
    expect(step).not.toContain(L('pair.setup.step_updated', { version: SAME }))
    // the browser was reloaded: it now runs the files Hermes ships
    routes.devices = [{ ...browser, ext_build: SHIPPED, last_seen: NOW_S + 5 }]
    await vi.advanceTimersByTimeAsync(RELOAD_POLL_MS + 50)
    await until(() => dialog(view.container)?.querySelector('[data-part="ext-update-ok"]'))
    const end = dialog(view.container)?.textContent ?? ''
    expect(end).toContain(L('pair.setup.step_restored', { version: SAME }))
    expect(end).not.toContain(L('pair.setup.step_updated', { version: SAME }))
  })
})

describe('an older number: the texts and the flow as today', () => {
  it('the Devices list: "Older extension (0.2.0)"', async () => {
    const line = await devicesLine(device(OLDER, null))
    expect(line).toContain(L('devices.outdated', { version: OLDER }))
  })

  it('the strip: older, the shipped version is ready, open the extension and click Update; "Update another way" opens the dialog', async () => {
    const view = await home(device(OLDER, null))
    const text = strip(view.container)?.textContent ?? ''
    expect(text).toContain(`${L('update_banner.offer', { name: NAME, bundled: SAME })} ${L('update_banner.self')}`)
    expect(text).not.toContain(L('update_banner.offer_files', { name: NAME }))
    expect(stripAction(view.container)?.textContent).toBe(L('update_banner.other_way'))
    click(stripAction(view.container))
    await until(() => dialog(view.container)?.querySelector('[data-part="ext-update-go"]'))
    expect(dialog(view.container)?.textContent).toContain(L('update_banner.self'))
    await flush(2)
    expect(posts()).toEqual([])
  })
})
