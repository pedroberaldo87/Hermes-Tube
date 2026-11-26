// After "Update the files", a browser that is still running the old copy has not pressed Reload yet, however long it
// takes the person to switch windows. The update strip and its dialog keep the Reload step and its drawing; nothing
// claims the browser loads another folder because time passed. The other-folder help stays reachable as a condition
// under the step ("if you pressed Reload and the browser is still listed…"), with the folder path, the copy button and
// "Open the Extensions page", shown only after the same delay as before (`OTHER_FOLDER_HELP_AFTER_MS`). Reload ends it as before.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Device, ExtensionSetupResult, ExtensionSetupStatus, StatusResponse, Tab, TabRules } from '../../shared/api-types'
import { PLUGIN_ID } from '../../shared/ids'
import { setPluginContext } from '../lib/ctx'
import { $dialogStack } from '../lib/dialogs'
import { $extUpdateDialog, $extUpdateRun, RELOAD_POLL_MS, OTHER_FOLDER_HELP_AFTER_MS, browserUpdateState } from '../lib/ext-update'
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
const BUNDLED = '0.2.0'
const PATH = '/home-folder/someone/HermesTube Extension'
const CHROME = { key: 'chrome', name: 'Google Chrome', extensions_url: 'chrome://extensions/', sandbox: null, app_id: null, folder_visible: true } as const
/** What the strip and the dialog said about another folder as a fact, before this change. */
const OLD_CLAIMS = ['Still the older version', 'probably loads HermesTube from another folder', 'Continua a versão antiga', 'deve carregar o HermesTube de outra pasta']

function device(ext: string, extra: Partial<Device> = {}): Device {
  return { id: 'd1', name: 'Chrome — macOS', created_at: NOW_S - 30 * 86_400, last_seen: NOW_S - 30, revoked_at: null, origin: null, ext_version: ext, ...extra }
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

const WRITTEN: ExtensionSetupResult = {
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
let installed: string

function backend() {
  const routes: Record<string, unknown> = {
    'GET /tabs': { items: TABS },
    'GET /status': serverStatus(),
    'GET /feed': { items: [], next_cursor: null, counts: { total: 0, new: 0 } },
    'GET /devices': () => ({ items: devices.map((d) => ({ ...d })) }),
    'GET /extension/setup': (): ExtensionSetupStatus => ({ state: 'installed', path: PATH, bundled_version: BUNDLED, installed_version: installed, platform: 'macos', browsers: [CHROME] }),
    'POST /extension/setup': () => {
      installed = BUNDLED
      return { ...WRITTEN }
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

const strip = (root: ParentNode) => root.querySelector<HTMLElement>('[data-part="ext-update"]')
const stripAction = (root: ParentNode) => strip(root)?.querySelector<HTMLElement>('[data-part="banner-action"]') ?? null
const dialog = (root: ParentNode) => root.querySelector<HTMLElement>('[data-part="ext-update-dialog"]')
const go = (root: ParentNode) => dialog(root)?.querySelector<HTMLElement>('[data-part="ext-update-go"]') ?? null
const help = (scope: ParentNode | null | undefined) => scope?.querySelector<HTMLElement>('[data-part="ext-update-other-folder"]') ?? null
const reloadArt = (scope: ParentNode | null | undefined) => scope?.querySelector('svg[data-part="ext-art"][data-art="reload"]') ?? null
const posts = () => sdkMock.restCalls.filter((c) => String(c.opts?.method ?? 'GET') === 'POST' && c.path.startsWith('/extension/setup'))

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
  devices = [device('0.1.0')]
  installed = '0.1.0'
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

/** Home with the strip, the dialog opened from it, and "Update and open Google Chrome" clicked; the dialog stays open. */
async function updated() {
  const { HomePage } = await import('../pages/home')
  const view = render(<HomePage />)
  await until(() => stripAction(view.container))
  click(stripAction(view.container))
  await until(() => go(view.container))
  click(go(view.container))
  await until(() => dialog(view.container)?.getAttribute('data-phase') === 'reload')
  return view
}

const dismiss = (root: ParentNode) => dialog(root)?.closest('[data-slot="dialog"]')?.querySelector<HTMLElement>('[data-slot="dialog-dismiss"]') ?? null

/** The Reload step with its drawing in the dialog; the strip behind it only sums up (D-13). */
function expectReloadStep(root: ParentNode, browser = 'Google Chrome') {
  expect(strip(root)?.getAttribute('data-phase')).toBe('reload')
  expect(strip(root)?.getAttribute('data-summary')).toBe('true')
  expect(strip(root)?.textContent).not.toContain(L('pair.setup.step_reload', { browser }))
  expect(reloadArt(strip(root))).toBeNull()
  expect(dialog(root)?.getAttribute('data-phase')).toBe('reload')
  const step = dialog(root)?.querySelector<HTMLElement>('[data-part="steps"] li[data-step="reload"]')
  expect(step?.getAttribute('data-status')).toBe('running')
  expect(step?.textContent).toContain(L('pair.setup.step_reload', { browser }))
  expect(reloadArt(step)).not.toBeNull()
}

describe('the browser still runs the old copy after the write: Reload was not pressed yet', () => {
  it('before the delay: the Reload step and drawing, no other-folder help', async () => {
    const view = await updated()
    // the old copy reads the state after the write (every 30 s), still the old version
    devices = [device('0.1.0', { last_seen: NOW_S + 20 })]
    await advance(OTHER_FOLDER_HELP_AFTER_MS - 10 * RELOAD_POLL_MS)
    await flush(5)
    expectReloadStep(view.container)
    expect(help(strip(view.container))).toBeNull()
    expect(help(dialog(view.container))).toBeNull()
  })

  it('after the delay: the Reload step and drawing stay in the dialog; the help is a condition under the step, with the path and both controls; nothing claims another folder', async () => {
    const view = await updated()
    devices = [device('0.1.0', { last_seen: NOW_S + 40 })]
    await advance(OTHER_FOLDER_HELP_AFTER_MS + 3 * RELOAD_POLL_MS)
    await flush(5)
    expectReloadStep(view.container)

    expect(help(strip(view.container))).toBeNull()
    for (const scope of [dialog(view.container)]) {
      const box = help(scope)
      expect(box, scope?.getAttribute('data-part') ?? '').not.toBeNull()
      expect(box?.textContent).toContain(L('update_banner.other_folder_if', { browser: 'Google Chrome' }))
      expect(box?.querySelector('[data-part="ext-update-path"]')?.textContent).toBe(PATH)
      expect(box?.querySelector('[data-slot="copy-button"]')?.getAttribute('data-text')).toBe(PATH)
      for (const claim of OLD_CLAIMS) expect(scope?.textContent).not.toContain(claim)
    }
    // the help sits under the Reload step of the dialog
    expect(help(dialog(view.container)?.querySelector('[data-part="steps"] li[data-step="reload"]'))).not.toBeNull()
    // "Open the Extensions page": the dialog's button, next to the help; the strip behind has none
    expect(stripAction(view.container)).toBeNull()
    expect(dialog(view.container)?.querySelector('[data-part="ext-update-reopen"]')?.textContent).toContain(L('pair.setup.reopen'))
    // the browser's line never says it is still old on a timer
    const row = dialog(view.container)?.querySelector<HTMLElement>('[data-part="ext-update-browser"][data-id="d1"]')
    expect(row?.getAttribute('data-state')).toBe('waiting')
    expect(row?.querySelector('[data-part="ext-update-note"]')).toBeNull()

    // still there much later, and nothing is written again by itself
    await advance(10 * 60_000)
    await flush(5)
    expectReloadStep(view.container)
    expect(help(dialog(view.container))).not.toBeNull()
    expect(posts()).toHaveLength(1)

    // the help's "Open the Extensions page" (the dialog's button) opens only the page again
    click(dialog(view.container)?.querySelector<HTMLElement>('[data-part="ext-update-reopen"]') ?? null)
    await flush(10)
    expect(posts()).toHaveLength(2)
    expect(posts()[1].opts?.body).toEqual({ browser: 'chrome', open_folder: false })

    // the dialog closed: the strip carries the step, its drawing, the help and the button again
    click(dismiss(view.container))
    await flush(5)
    expect(strip(view.container)?.textContent).toContain(L('pair.setup.step_reload', { browser: 'Google Chrome' }))
    expect(reloadArt(strip(view.container))).not.toBeNull()
    expect(help(strip(view.container))?.textContent).toContain(L('update_banner.other_folder_if', { browser: 'Google Chrome' }))
    expect(stripAction(view.container)?.textContent).toBe(L('pair.setup.reopen'))
  })

  it('PT-BR: the help in Portuguese', async () => {
    sdkMock.locale.set('pt-BR')
    const view = await updated()
    devices = [device('0.1.0', { last_seen: NOW_S + 40 })]
    await advance(OTHER_FOLDER_HELP_AFTER_MS + 3 * RELOAD_POLL_MS)
    await flush(5)
    expect(help(dialog(view.container))?.textContent).toContain(P('update_banner.other_folder_if', { browser: 'Google Chrome' }))
    for (const claim of OLD_CLAIMS) expect(view.text()).not.toContain(claim)
  })

  it('Reload ends it as before: "Extension updated", the strip goes away', async () => {
    const view = await updated()
    devices = [device('0.1.0', { last_seen: NOW_S + 40 })]
    await advance(OTHER_FOLDER_HELP_AFTER_MS + 3 * RELOAD_POLL_MS)
    await flush(5)
    expect(help(dialog(view.container))).not.toBeNull()
    devices = [device(BUNDLED, { last_seen: NOW_S + 80 })]
    await advance(RELOAD_POLL_MS + 10)
    await until(() => dialog(view.container)?.getAttribute('data-phase') === 'done')
    expect(dialog(view.container)?.textContent).toContain(L('pair.setup.updated_title'))
    expect(strip(view.container)).toBeNull()
  })

  it('the rule: a browser that talked after the write with the old copy is waiting, before and after the delay', () => {
    const input = { bundled: BUNDLED, runAt: NOW_S * 1000, folderCurrent: true, nowMs: NOW_S * 1000 + 1000 }
    const talked = device('0.1.0', { last_seen: NOW_S + 1 })
    expect(browserUpdateState(talked, input)).toBe('waiting')
    expect(browserUpdateState(talked, { ...input, nowMs: NOW_S * 1000 + OTHER_FOLDER_HELP_AFTER_MS })).toBe('waiting')
    expect(browserUpdateState(talked, { ...input, nowMs: NOW_S * 1000 + 60 * 60_000 })).toBe('waiting')
  })
})
