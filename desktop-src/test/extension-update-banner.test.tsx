// Updating the browser extension from the strip at the top of Subscriptions, Manage and Cleanup.
//   - The strip shows when a paired browser (not revoked, seen in the last 7 days) runs an older extension than the one
//     the plugin ships (`ext_version` older, or `null`: an extension that does not report it). A pairing nobody used
//     for more than 7 days, a revoked one, the same or a newer version, or a plugin that does not report versions:
//     no strip.
//   - "Update the extension" opens a dialog (extension-update-dialog.test.tsx); its "Update and open {browser}" sends one
//     `POST /extension/setup` with the detected browser and `open_folder: false`; nothing before it.
//   - Then the strip names the step left (Reload on the extension's card) with a link that opens the Extensions page
//     again (`open_folder: false`); `GET /devices` is read again every few seconds and the strip goes away once the
//     browser reports the new version.
//   - Still the old copy a while later: the Reload step stays, and under it what to do if Reload was pressed (another
//     folder, with the folder Hermes updated). No second write by itself.
//   - A window connected to a Hermes on another computer: no strip (the extension offers its own Update).
//   - One place decides it: the strip sits above every tab (components/SectionNav.tsx), never among a tab's own
//     notices; a dropped connection, YouTube's feed down and the scan notices stay the tab's own, next to it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Device, ExtensionSetupResult, ExtensionSetupStatus, StatusResponse, Tab, TabRules } from '../../shared/api-types'
import { PLUGIN_ID } from '../../shared/ids'
import { LIVE_POLL_MS, olderExtension as olderFromModel } from '../dialogs/onboarding/model'
import { setPluginContext } from '../lib/ctx'
import { $dialogStack } from '../lib/dialogs'
import { $extUpdateRun, RECENT_DEVICE_S, RELOAD_POLL_MS, OTHER_FOLDER_HELP_AFTER_MS, olderExtension, outdatedDevices, setupBrowserFor } from '../lib/ext-update'
import { pickExtNotice } from '../lib/ext-notice'
import { registerLocales } from './locales'
import { $windowVisible } from '../lib/status'
import { pickBanner as pickHomeBanner } from '../pages/home/banners'
import { pickBanner as pickCleanupBanner } from '../pages/cleanup/model'
import enCommon from '../locales/en/common.json'
import enOnboarding from '../locales/en/onboarding.json'
import ptOnboarding from '../locales/pt-BR/onboarding.json'
import { textOf } from './fake-rest'
import { advance, click, flush, render, until } from './render'
import { createMockCtx, host, sdkMock } from './sdk-mock'

const L = (key: string, vars?: Record<string, string | number>) => textOf(enOnboarding, key, vars)
const P = (key: string, vars?: Record<string, string | number>) => textOf(ptOnboarding, key, vars)

const NOW_S = 1_762_700_000
const DAY = 86_400
const BUNDLED = '0.2.0'
const PATH = '/home-folder/someone/HermesTube Extension'
const CHROME = { key: 'chrome', name: 'Google Chrome', extensions_url: 'chrome://extensions/', sandbox: null, app_id: null, folder_visible: true } as const
const BRAVE = { key: 'brave', name: 'Brave', extensions_url: 'brave://extensions/', sandbox: null, app_id: null, folder_visible: true } as const

function device(id: string, ext: string | null | undefined, extra: Partial<Device> = {}): Device {
  return {
    id,
    name: 'Chrome — macOS',
    created_at: NOW_S - 30 * DAY,
    last_seen: NOW_S - 30,
    revoked_at: null,
    origin: null,
    ...(ext === undefined ? {} : { ext_version: ext }),
    ...extra
  }
}

function serverStatus(extra: Partial<StatusResponse> = {}): StatusResponse {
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

function result(extra: Partial<ExtensionSetupResult> = {}): ExtensionSetupResult {
  return {
    state: 'installed',
    action: 'updated',
    path: PATH,
    version: BUNDLED,
    opened: { extensions_page: true, folder: false },
    open_problem: null,
    platform: 'macos',
    browser: CHROME,
    ...extra
  }
}

type Route = unknown | ((body: unknown) => unknown)
let routes: Record<string, Route>
let devices: Device[]

function backend() {
  sdkMock.restHandler = (path, opts) => {
    const method = String(opts?.method ?? 'GET').toUpperCase()
    const key = `${method} ${path.split('?')[0]}`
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

function rules(include: Partial<TabRules['include']>): TabRules {
  return {
    include: { folders: [], tags: [], channels: [], themes: [], lenses: [], all: false, favorites: false, ...include },
    exclude: { folders: [], tags: [], channels: [], shorts: false },
    filters: { only_new: true, per_channel: null, min_s: null, max_s: null },
    mode: 'fresh'
  } as TabRules
}
const TABS: Tab[] = [{ id: 'all-new', name: 'All new', kind: 'mixed', rules: rules({ all: true }), icon: null, filters: {}, sort: 0, builtin: true }]

const posts = () => sdkMock.restCalls.filter((c) => String(c.opts?.method ?? 'GET') === 'POST' && c.path.startsWith('/extension/setup'))
const setupReads = () => sdkMock.restCalls.filter((c) => String(c.opts?.method ?? 'GET') === 'GET' && c.path.startsWith('/extension/setup')).length
const deviceReads = () => sdkMock.restCalls.filter((c) => String(c.opts?.method ?? 'GET') === 'GET' && c.path.startsWith('/devices')).length
const strip = (root: ParentNode) => root.querySelector<HTMLElement>('[data-part="ext-update"]')
const phaseOf = (root: ParentNode) => strip(root)?.getAttribute('data-phase') ?? null
const action = (root: ParentNode) => strip(root)?.querySelector<HTMLElement>('[data-part="banner-action"]') ?? null
const hostAny = host as unknown as Record<string, unknown>

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW_S * 1000)
  const h = createMockCtx(PLUGIN_ID)
  setPluginContext(h.ctx)
  registerLocales(h.ctx)
  $windowVisible.set(true)
  $dialogStack.set([])
  devices = [device('d1', '0.1.0')]
  routes = {
    'GET /tabs': { items: TABS },
    'GET /status': serverStatus(),
    'GET /feed': { items: [], next_cursor: null, counts: { total: 0, new: 0 } },
    'GET /devices': () => ({ items: devices.map((d) => ({ ...d })) }),
    'GET /extension/setup': () => ({ ...SETUP }),
    'POST /extension/setup': () => result(),
    'GET /playlists': { items: [] },
    'GET /demo': { loaded: false }
  }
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
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const answered = (key: string) => sdkMock.restCalls.some((c) => `${String(c.opts?.method ?? 'GET').toUpperCase()} ${c.path.split('?')[0]}` === key)

/**
 * Mounts Home and waits (bounded by real time, the clock does not move) for what the test is about: the strip
 * itself, or, when the test expects no strip, for the reads that decide it to have been made and settled, so a
 * "no strip" is the answer and not a render that has not happened yet.
 */
async function mountHome(expect: 'strip' | 'no-strip' = 'strip') {
  const { HomePage } = await import('../pages/home')
  const view = render(<HomePage />)
  await flush(15)
  if (expect === 'strip') await until(() => strip(view.container))
  else {
    // The devices and the status decide; the setup read only happens when a browser could need the update.
    await until(() => answered('GET /devices') && answered('GET /status'))
    await flush(15)
  }
  return view
}

const goButton = (root: ParentNode) => root.querySelector<HTMLElement>('[data-part="ext-update-dialog"] [data-part="ext-update-go"]')

/** The update through the dialog the strip opens ("Update and open {browser}"); then the dialog is closed, leaving
 * the strip alone on screen. */
async function update(root: ParentNode) {
  click(action(root))
  await until(() => goButton(root))
  click(goButton(root))
  await flush(10)
  const dismiss = root.querySelector<HTMLElement>('[data-part="ext-update-dialog"]')?.closest('[data-slot="dialog"]')?.querySelector<HTMLElement>('[data-slot="dialog-dismiss"]')
  if (dismiss) click(dismiss)
  await flush(2)
}

// ------------------------------------------------------------------ the rule

describe('which browsers count', () => {
  it('older or unreported, paired, not revoked and seen in the last 7 days', () => {
    const items = [
      device('old', '0.1.0'),
      device('silent', null),
      device('same', BUNDLED),
      device('newer', '0.3.0'),
      device('unknown', undefined),
      device('revoked', '0.1.0', { revoked_at: NOW_S - 60 }),
      device('stale', '0.1.0', { last_seen: NOW_S - 8 * DAY }),
      device('edge', '0.1.0', { last_seen: NOW_S - RECENT_DEVICE_S }),
      device('never', '0.1.0', { last_seen: null })
    ]
    expect(outdatedDevices(items, BUNDLED, NOW_S).map((d) => d.id)).toEqual(['old', 'silent', 'edge'])
    expect(outdatedDevices(items, null, NOW_S)).toEqual([])
    expect(RECENT_DEVICE_S).toBe(7 * DAY)
  })

  it('the version comparison is the one the device list already uses', () => {
    expect(olderFromModel).toBe(olderExtension)
    expect(olderExtension('0.1.0', BUNDLED)).toBe(true)
    expect(olderExtension(null, BUNDLED)).toBe(true)
    expect(olderExtension('0.3.0', BUNDLED)).toBe(false)
  })

  it('the browser named by the device when it is installed, else the first one found', () => {
    expect(setupBrowserFor([device('d', '0.1.0', { name: 'Brave — Linux' })], [CHROME, BRAVE])).toBe('brave')
    expect(setupBrowserFor([device('d', '0.1.0', { name: 'Edge — Windows' })], [CHROME, BRAVE])).toBe('chrome')
    expect(setupBrowserFor([device('d', '0.1.0')], [])).toBeNull()
  })

  it('reads the device list again at the pace the setup dialog uses while it waits for Reload', () => {
    expect(RELOAD_POLL_MS).toBe(LIVE_POLL_MS)
    expect(OTHER_FOLDER_HELP_AFTER_MS).toBeGreaterThanOrEqual(30_000)
  })
})

describe('the tabs keep their own notices; the update is not one of them', () => {
  const on = serverStatus()
  const off = serverStatus({ devices_online: 0 })
  it('the extension notice: never paired, then disconnected; nothing else', () => {
    expect(pickExtNotice({ status: off, neverPaired: false, needed: true })).toBe('ext_disconnected')
    expect(pickExtNotice({ status: off, neverPaired: true, needed: true })).toBe('ext_not_paired')
    expect(pickExtNotice({ status: on, neverPaired: false, needed: true })).toBeNull()
    expect(pickExtNotice({ status: on, neverPaired: null, needed: true })).toBeNull()
  })

  it('Subscriptions: videos arriving, YouTube feed down, the extension notice', () => {
    expect(pickHomeBanner({ status: on, subscribed: 3, arriving: false, neverPaired: false })).toBeNull()
    expect(pickHomeBanner({ status: serverStatus({ rss_down_since: NOW_S - 600 }), subscribed: 3, arriving: false, neverPaired: false })).toBe('rss_down')
    expect(pickHomeBanner({ status: on, subscribed: 3, arriving: true, neverPaired: false })).toBe('arriving')
  })

  it('Cleanup: scan, server, extension server, then the model notice', () => {
    const base = { scanPhase: 'idle' as const, statusFailed: false, needsExtension: true, noModel: true, neverPaired: false }
    expect(pickCleanupBanner({ ...base, status: on })).toBe('no_model')
    expect(pickCleanupBanner({ ...base, status: serverStatus({ ext_endpoint_up: false }) })).toBe('ext_endpoint_down')
    expect(pickCleanupBanner({ ...base, status: undefined, statusFailed: true })).toBe('server_down')
    expect(pickCleanupBanner({ ...base, status: on, scanPhase: 'scanning' })).toBe('scanning')
  })
})

// ------------------------------------------------------------------ Subscriptions

describe('Subscriptions: the strip', () => {
  it('shows with the old version and the button, and does nothing on its own', async () => {
    const view = await mountHome()
    expect(phaseOf(view.container)).toBe('offer')
    expect(strip(view.container)?.textContent).toContain(L('update_banner.offer', { name: 'Chrome — macOS', bundled: BUNDLED }))
    expect(action(view.container)?.textContent).toBe(L('update_banner.other_way'))
    await advance(10 * 60_000)
    expect(posts()).toHaveLength(0)
  })

  it('an extension that does not report its version (the first one) gets the strip too', async () => {
    devices = [device('d1', null)]
    const view = await mountHome()
    expect(phaseOf(view.container)).toBe('offer')
    expect(strip(view.container)?.textContent).toContain(L('update_banner.offer', { name: 'Chrome — macOS', bundled: BUNDLED }))
  })

  it.each([
    ['revoked', [device('d1', '0.1.0', { revoked_at: NOW_S - 60 })]],
    ['last seen more than 7 days ago', [device('d1', '0.1.0', { last_seen: NOW_S - 8 * DAY })]],
    ['same version', [device('d1', BUNDLED)]],
    ['newer than the plugin', [device('d1', '0.9.0')]],
    ['version not known (older plugin)', [device('d1', undefined)]]
  ])('no strip: %s', async (_label, list) => {
    devices = list as Device[]
    const view = await mountHome('no-strip')
    expect(strip(view.container)).toBeNull()
  })

  it('the dead pairing next to an up-to-date browser keeps no strip on', async () => {
    devices = [device('dead', null, { last_seen: NOW_S - 12 * DAY }), device('live', BUNDLED)]
    const view = await mountHome('no-strip')
    expect(strip(view.container)).toBeNull()
  })

  it('no strip while the plugin version is unknown (no bundled build, failed read)', async () => {
    routes['GET /extension/setup'] = () => ({ ...SETUP, state: 'unavailable', bundled_version: null })
    let view = await mountHome('no-strip')
    expect(strip(view.container)).toBeNull()
    view.unmount()
    routes['GET /extension/setup'] = () => {
      throw { code: 'internal', message: 'x' }
    }
    view = await mountHome('no-strip')
    expect(strip(view.container)).toBeNull()
  })

  it('a dropped connection: the tab says so (Reconnect) and the update stays above it (a closed browser needs Reload when it opens)', async () => {
    routes['GET /status'] = serverStatus({ devices_online: 0 })
    devices = [device('d1', '0.1.0', { last_seen: NOW_S - 3 * DAY })]
    const view = await mountHome()
    expect(view.text()).toContain('Reconnect')
    expect(phaseOf(view.container)).toBe('offer')
    expect(view.container.querySelector('[data-part="page-banner"] [data-part="ext-update"]')).toBeNull()
  })

  it('the strip opens the dialog; its button: one POST with the detected browser, then the Reload step with a link to the page', async () => {
    const view = await mountHome()
    click(action(view.container))
    await flush(5)
    expect(posts()).toHaveLength(0) // the strip only opens the dialog
    // with the dialog open the strip only sums up: no button of its own (D-13); closing it brings the button back
    expect(action(view.container)).toBeNull()
    click(view.container.querySelector<HTMLElement>('[data-part="ext-update-dialog"]')?.closest('[data-slot="dialog"]')?.querySelector<HTMLElement>('[data-slot="dialog-dismiss"]') ?? null)
    await flush(2)
    await update(view.container)
    expect(posts()).toHaveLength(1)
    expect(posts()[0].opts?.body).toEqual({ browser: 'chrome', open_folder: false })
    expect(phaseOf(view.container)).toBe('reload')
    expect(strip(view.container)?.textContent).toContain(L('update_banner.updated'))
    expect(strip(view.container)?.textContent).toContain(L('pair.setup.step_reload', { browser: 'Google Chrome' }))
    expect(action(view.container)?.textContent).toBe(L('pair.setup.reopen'))
    // the link opens the Extensions page again, never the folder
    click(action(view.container))
    await flush(10)
    expect(posts()).toHaveLength(2)
    expect(posts()[1].opts?.body).toEqual({ browser: 'chrome', open_folder: false })
    expect(phaseOf(view.container)).toBe('reload')
  })

  it('the strip goes away by itself once the browser reports the new version', async () => {
    const view = await mountHome()
    await update(view.container)
    expect(phaseOf(view.container)).toBe('reload')
    const before = deviceReads()
    await advance(RELOAD_POLL_MS * 2)
    expect(deviceReads()).toBeGreaterThan(before) // read again while it waits
    devices = [device('d1', BUNDLED)]
    await advance(RELOAD_POLL_MS + 10)
    expect(strip(view.container)).toBeNull()
    expect(posts()).toHaveLength(1)
  })

  it('still the old copy a while after the click: the Reload step stays, with what to do if Reload was pressed and the folder; no second write', async () => {
    const view = await mountHome()
    await update(view.container)
    devices = [device('d1', '0.1.0', { last_seen: NOW_S + 40 })]
    await advance(OTHER_FOLDER_HELP_AFTER_MS + RELOAD_POLL_MS)
    expect(phaseOf(view.container)).toBe('reload')
    const text = strip(view.container)?.textContent ?? ''
    expect(text).toContain(L('pair.setup.step_reload', { browser: 'Google Chrome' }))
    expect(text).toContain(L('update_banner.other_folder_if', { browser: 'Google Chrome' }))
    expect(text).not.toContain(L('update_banner.loads_other_folder', { browser: 'Google Chrome' }))
    expect(strip(view.container)?.querySelector('[data-slot="copy-button"]')?.getAttribute('data-text')).toBe(PATH)
    expect(strip(view.container)?.querySelector('[data-part="ext-update-path"]')?.textContent).toBe(PATH)
    await advance(10 * 60_000)
    expect(posts()).toHaveLength(1) // no loop
  })

  it('a browser that was not seen since the click gets no other-folder help', async () => {
    const view = await mountHome()
    await update(view.container)
    await advance(OTHER_FOLDER_HELP_AFTER_MS + RELOAD_POLL_MS)
    expect(phaseOf(view.container)).toBe('reload')
    expect(strip(view.container)?.querySelector('[data-part="ext-update-other-folder"]')).toBeNull()
  })

  it('the folder did not exist (the browser loads another one): says so at once, with the path', async () => {
    routes['POST /extension/setup'] = () => result({ action: 'installed', opened: { extensions_page: true, folder: true } })
    const view = await mountHome()
    await update(view.container)
    expect(phaseOf(view.container)).toBe('other_folder')
    expect(strip(view.container)?.textContent).toContain(L('update_banner.loads_other_folder', { browser: 'Google Chrome' }))
    expect(strip(view.container)?.querySelector('[data-part="ext-update-path"]')?.textContent).toBe(PATH)
  })

  it('the Extensions page did not open: the Reload step gives its address', async () => {
    routes['POST /extension/setup'] = () => result({ opened: { extensions_page: false, folder: false }, open_problem: 'failed' })
    const view = await mountHome()
    await update(view.container)
    expect(strip(view.container)?.textContent).toContain(L('pair.setup.step_reload', { browser: 'Google Chrome' }))
    expect(strip(view.container)?.textContent).toContain(L('pair.setup.open_yourself'))
    expect(strip(view.container)?.textContent).toContain('chrome://extensions/')
  })

  it('the write failed: says so and offers to try again (one more POST only on that click)', async () => {
    routes['POST /extension/setup'] = () => {
      throw { code: 'internal', message: 'disk', reason: 'write_failed' }
    }
    const view = await mountHome()
    await update(view.container)
    expect(phaseOf(view.container)).toBe('error')
    expect(strip(view.container)?.textContent).toContain(L('pair.setup.error_title'))
    await advance(60_000)
    expect(posts()).toHaveLength(1)
    expect(action(view.container)?.textContent).toBe(enCommon.retry)
    routes['POST /extension/setup'] = () => result()
    click(action(view.container)) // the strip's button opens the dialog, where "Try again" is
    await flush(5)
    expect(posts()).toHaveLength(1)
    click(view.container.querySelector('[data-part="ext-update-dialog"] [data-part="banner-action"]'))
    await flush(10)
    expect(posts()).toHaveLength(2)
    expect(phaseOf(view.container)).toBe('reload')
  })

  it('a window connected to a Hermes on another computer: no strip, nothing acts on that computer', async () => {
    hostAny.connections = () => Promise.resolve([{ id: 'conn-2', kind: 'remote', label: 'Studio Mac', primary: true, tokenSet: true, tokenPreview: null }])
    const view = await mountHome('no-strip')
    expect(strip(view.container)).toBeNull()
    await advance(60_000)
    expect(posts()).toHaveLength(0)
    // not even the read: it lists the browsers installed on that computer, and its cached answer would bring the
    // "older extension" line back into the Devices list next to the notice
    expect(setupReads()).toBe(0)
    const { OnboardingDialog } = await import('../dialogs/onboarding')
    const dialog = render(<OnboardingDialog step="pair" onClose={() => undefined} />)
    await flush(20)
    await advance(1_000)
    await flush(10)
    expect(dialog.container.querySelector('[data-part="pair-remote"]')).not.toBeNull()
    expect(dialog.container.querySelector('[data-part="device-outdated"]')).toBeNull()
    expect(setupReads()).toBe(0)
  })

  it('the step survives moving to another page and back', async () => {
    let view = await mountHome()
    await update(view.container)
    view.unmount()
    view = await mountHome()
    expect(phaseOf(view.container)).toBe('reload')
  })
})

// ------------------------------------------------------------------ where to click (the Reload drawing)

describe('Subscriptions: the Reload drawing in the strip', () => {
  const art = (root: ParentNode) => [...(strip(root)?.querySelectorAll('svg[data-part="ext-art"]') ?? [])]

  it('no drawing on the first step', async () => {
    const view = await mountHome()
    expect(phaseOf(view.container)).toBe('offer')
    expect(art(view.container)).toHaveLength(0)
    expect(view.container.querySelector('svg[data-part="ext-art"]')).toBeNull()
  })

  it('second step ("Files updated. One step left:"): the small Reload drawing with the version written, inside the strip', async () => {
    const view = await mountHome()
    await update(view.container)
    expect(phaseOf(view.container)).toBe('reload')
    const svgs = art(view.container)
    expect(svgs).toHaveLength(1)
    expect(svgs[0].getAttribute('data-art')).toBe('reload')
    expect(svgs[0].getAttribute('data-size')).toBe('small')
    expect(svgs[0].getAttribute('aria-label')).toBe(L('pair.setup.art.reload_label'))
    expect([...svgs[0].querySelectorAll('text')].map((t) => t.textContent)).toContain(BUNDLED)
    // inside the strip's text, after the step it illustrates
    expect(svgs[0].closest('[data-part="banner"]')).not.toBeNull()
    expect(view.container.querySelectorAll('svg[data-part="ext-art"]')).toHaveLength(1)
  })

  it('PT-BR: the drawing speaks Portuguese', async () => {
    sdkMock.locale.set('pt-BR')
    try {
      const view = await mountHome()
      await update(view.container)
      const svg = art(view.container)[0]
      expect(svg.getAttribute('aria-label')).toBe(P('pair.setup.art.reload_label'))
      expect([...svg.querySelectorAll('text')].map((t) => t.textContent)).toEqual(expect.arrayContaining([P('pair.setup.art.details'), P('pair.setup.art.remove')]))
    } finally {
      sdkMock.locale.set('en')
    }
  })

  it('no drawing once the strip says the browser loads another folder, nor on an error', async () => {
    routes['POST /extension/setup'] = () => result({ action: 'installed', opened: { extensions_page: true, folder: true } })
    let view = await mountHome()
    await update(view.container)
    expect(phaseOf(view.container)).toBe('other_folder')
    expect(art(view.container)).toHaveLength(0)
    view.unmount()
    $extUpdateRun.set(null)
    routes['POST /extension/setup'] = () => {
      throw { code: 'internal', message: 'disk' }
    }
    view = await mountHome()
    await update(view.container)
    expect(phaseOf(view.container)).toBe('error')
    expect(art(view.container)).toHaveLength(0)
  })
})

// ------------------------------------------------------------------ Manage and Cleanup

describe('the same strip in Manage and Cleanup', () => {
  it('Manage', async () => {
    const { ManagePage } = await import('../pages/manage')
    routes['GET /channels'] = { items: [], total: 0 }
    routes['GET /folders'] = { items: [] }
    routes['GET /tags'] = { items: [] }
    const view = render(<ManagePage />)
    await flush(15)
    expect(phaseOf(view.container)).toBe('offer')
    expect(view.container.querySelector('[data-part="shell-strip"] [data-part="ext-update"]')).not.toBeNull()
    expect(view.container.querySelector('[data-part="page-banner"] [data-part="ext-update"]')).toBeNull()
    await update(view.container)
    expect(posts()).toHaveLength(1)
  })

  it('Cleanup', async () => {
    const { CleanupPage } = await import('../pages/cleanup')
    routes['GET /cleanup'] = { scan: null, channels: {} }
    routes['GET /queue'] = { items: [], pending: 0 }
    routes['GET /channels'] = { items: [], total: 0 }
    const view = render(<CleanupPage />)
    await flush(15)
    expect(phaseOf(view.container)).toBe('offer')
    expect(action(view.container)?.textContent).toBe(L('update_banner.other_way'))
  })
})

// ------------------------------------------------------------------ texts

describe('the new texts', () => {
  const KEYS = ['offer', 'busy', 'updated', 'loads_other_folder', 'other_folder_if']
  const VARS = { name: 'Chrome — macOS', bundled: BUNDLED, browser: 'Google Chrome' }
  it.each(KEYS)('update_banner.%s exists in en and pt-BR, translated, without placeholders left', (k) => {
    const en = L(`update_banner.${k}`, VARS)
    const pt = P(`update_banner.${k}`, VARS)
    expect(pt).not.toBe(en)
    for (const s of [en, pt]) expect(s).not.toMatch(/\{\w+\}/)
  })
})
