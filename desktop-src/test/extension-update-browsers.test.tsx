// The update follows each browser, by what it said — never by a timer of its own:
//   - two "Chrome — macOS" (a real one and a pairing left behind by a copy removed long ago): the real one reports the
//     new version → "Extension updated" with OK, at once; the other never talks → it stays listed as "didn't respond;
//     if it is closed, press Reload when you open it", with Disconnect, and never holds the OK;
//   - a browser that talked after the click with the old copy → still waiting for Reload, however long; the
//     other-folder help shows under the step after a while (a condition, never a claim about the browser);
//   - Disconnect (the person's click, never automatic) removes the line; a failure brings it back with the error;
//   - each name comes with when it was last seen;
//   - the strip: the full amber notice (bold title, solid button) while a living browser has a step left; a browser
//     that only did not respond is a calm line with Disconnect, with no deadline;
//   - the strip is decided in one place: above every tab of the single page (Subscriptions, Manage, Cleanup, Extras,
//     Watch), once, never inside a tab.
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Device, ExtensionSetupResult, ExtensionSetupStatus, StatusResponse, Tab, TabRules } from '../../shared/api-types'
import { PLUGIN_ID } from '../../shared/ids'
import { ShellPage } from '../components'
import { formatRelative } from '../components/kit'
import { setPluginContext } from '../lib/ctx'
import { $dialogStack } from '../lib/dialogs'
import { $extUpdateDialog, $extUpdateRun, BROWSER_ALIVE_S, RELOAD_POLL_MS, OTHER_FOLDER_HELP_AFTER_MS, browserUpdateState, dialogEnd } from '../lib/ext-update'
import { $nav, PAGE_SECTIONS, setSectionGuard, showSection } from '../lib/nav'
import { $windowVisible } from '../lib/status'
import { cx } from '../lib/style'
import enOnboarding from '../locales/en/onboarding.json'
import ptOnboarding from '../locales/pt-BR/onboarding.json'
import { textOf } from './fake-rest'
import { registerLocales } from './locales'
import { advance, click, flush, render, until } from './render'
import { createMockCtx, sdkMock } from './sdk-mock'

const L = (key: string, vars?: Record<string, string | number>) => textOf(enOnboarding, key, vars)
const P = (key: string, vars?: Record<string, string | number>) => textOf(ptOnboarding, key, vars)

const NOW_S = 1_762_700_000
const DAY = 86_400
const BUNDLED = '0.2.0'
const PATH = '/home-folder/someone/HermesTube Extension'
const CHROME = { key: 'chrome', name: 'Google Chrome', extensions_url: 'chrome://extensions/', sandbox: null, app_id: null, folder_visible: true } as const

function device(id: string, ext: string | null, extra: Partial<Device> = {}): Device {
  return { id, name: 'Chrome — macOS', created_at: NOW_S - 30 * DAY, last_seen: NOW_S - 30, revoked_at: null, origin: null, ext_version: ext, ...extra }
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

function rules(include: Partial<TabRules['include']>): TabRules {
  return {
    include: { folders: [], tags: [], channels: [], themes: [], lenses: [], all: false, favorites: false, ...include },
    exclude: { folders: [], tags: [], channels: [], shorts: false },
    filters: { only_new: true, per_channel: null, min_s: null, max_s: null },
    mode: 'fresh'
  } as TabRules
}
const TABS: Tab[] = [{ id: 'all-new', name: 'All new', kind: 'mixed', rules: rules({ all: true }), icon: null, filters: {}, sort: 0, builtin: true }]

type Route = unknown | ((body: unknown, path: string) => unknown)
let routes: Record<string, Route>
let devices: Device[]
let installed: string

function backend() {
  sdkMock.restHandler = (path, opts) => {
    const clean = path.split('?')[0]
    const method = String(opts?.method ?? 'GET').toUpperCase()
    const key = /^\/devices\/[^/]+\/revoke$/.test(clean) ? `${method} /devices/{id}/revoke` : `${method} ${clean}`
    if (!(key in routes)) return { ok: false, error: { code: 'not_found', message: `no route ${key}` } }
    const route = routes[key]
    return Promise.resolve()
      .then(() => (typeof route === 'function' ? (route as (b: unknown, p: string) => unknown)(opts?.body, clean) : route))
      .then(
        (data) => ({ ok: true, data }),
        (error: unknown) => ({ ok: false, error })
      )
  }
}

// the laptop of the report: the real Chrome and a pairing left behind 3 days ago, with the same name
const REAL = 'dev_10c88'
const ORPHAN = 'dev_5d34'
const airDevices = () => [device(REAL, '0.1.0', { last_seen: NOW_S - 20 }), device(ORPHAN, '0.1.0', { created_at: NOW_S - 3 * DAY, last_seen: NOW_S - 3 * DAY })]

const revokes = () => sdkMock.restCalls.filter((c) => String(c.opts?.method ?? 'GET') === 'POST' && /\/devices\/.+\/revoke$/.test(c.path))
const strip = (root: ParentNode) => root.querySelector<HTMLElement>('[data-part="ext-update"]')
const strips = (root: ParentNode) => root.querySelectorAll('[data-part="ext-update"]')
const stripAction = (root: ParentNode) => root.querySelector<HTMLElement>('[data-part="ext-update"]:not([data-phase="silent"]) [data-part="banner-action"]')
const dialog = (root: ParentNode) => root.querySelector<HTMLElement>('[data-part="ext-update-dialog"]')
const phaseOf = (root: ParentNode) => dialog(root)?.getAttribute('data-phase') ?? null
const inDialog = (root: ParentNode, sel: string) => dialog(root)?.querySelector<HTMLElement>(sel) ?? null
const go = (root: ParentNode) => inDialog(root, '[data-part="ext-update-go"]')
const rowIn = (scope: ParentNode | null | undefined, id: string) => scope?.querySelector<HTMLElement>(`[data-part="ext-update-browser"][data-id="${id}"]`) ?? null
const calm = (root: ParentNode) => root.querySelector<HTMLElement>('[data-part="ext-update"][data-phase="silent"]')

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
  devices = airDevices()
  installed = '0.1.0'
  routes = {
    'GET /tabs': { items: TABS },
    'GET /status': serverStatus(),
    'GET /feed': { items: [], next_cursor: null, counts: { total: 0, new: 0 } },
    'GET /devices': () => ({ items: devices.map((d) => ({ ...d })) }),
    'GET /extension/setup': (): ExtensionSetupStatus => ({ state: 'installed', path: PATH, bundled_version: BUNDLED, installed_version: installed, platform: 'macos', browsers: [CHROME] }),
    'POST /extension/setup': () => {
      installed = BUNDLED
      return result()
    },
    'POST /devices/{id}/revoke': (_b: unknown, path: string) => {
      const id = decodeURIComponent(path.split('/')[2])
      devices = devices.map((d) => (d.id === id ? { ...d, revoked_at: NOW_S } : d))
      return { revoked: true }
    },
    'GET /playlists': { items: [] },
    'GET /demo': { loaded: false },
    'GET /channels': { items: [], total: 0 },
    'GET /folders': { items: [] },
    'GET /tags': { items: [] }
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
  sdkMock.locale.set('en')
  setSectionGuard('watch', null)
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})


async function mountHome() {
  const { HomePage } = await import('../pages/home')
  const view = render(<HomePage />)
  await until(() => stripAction(view.container))
  return view
}

async function openAndUpdate(root: ParentNode) {
  click(stripAction(root))
  await until(() => go(root))
  click(go(root))
  await until(() => phaseOf(root) === 'reload')
}

/** The real Chrome is reloaded: it reads the state at once and reports the new version. */
function realReloads(at = NOW_S + 5) {
  devices = devices.map((d) => (d.id === REAL ? { ...d, ext_version: BUNDLED, last_seen: at } : d))
}

// ------------------------------------------------------------------ the rule

describe('where each browser stands', () => {
  const base = { bundled: BUNDLED, runAt: NOW_S * 1000, folderCurrent: true, nowMs: NOW_S * 1000 + 1000 }
  it('by what it said: new version, talked after the click, or silent; alive = still waiting', () => {
    expect(browserUpdateState(device('a', BUNDLED), base)).toBe('updated')
    // talked after the click with the old version: waiting for Reload, however long
    expect(browserUpdateState(device('a', '0.1.0', { last_seen: NOW_S + 1 }), base)).toBe('waiting')
    expect(browserUpdateState(device('a', '0.1.0', { last_seen: NOW_S + 1 }), { ...base, nowMs: NOW_S * 1000 + OTHER_FOLDER_HELP_AFTER_MS })).toBe('waiting')
    // not since the click, but alive: its next read is coming
    expect(browserUpdateState(device('a', '0.1.0', { last_seen: NOW_S - 30 }), base)).toBe('waiting')
    // not since the click and not alive: silent (closed, or gone)
    expect(browserUpdateState(device('a', '0.1.0', { last_seen: NOW_S - 3 * DAY }), base)).toBe('silent')
    expect(browserUpdateState(device('a', '0.1.0', { last_seen: NOW_S - BROWSER_ALIVE_S - 1 }), base)).toBe('silent')
    // before any update (the folder is still the old one): a closed browser just waits for it
    expect(browserUpdateState(device('a', '0.1.0', { last_seen: NOW_S - 3 * DAY }), { ...base, runAt: null, folderCurrent: false })).toBe('waiting')
    // the folder was already updated (another session): a closed browser is silent with no click
    expect(browserUpdateState(device('a', '0.1.0', { last_seen: NOW_S - 3 * DAY }), { ...base, runAt: null })).toBe('silent')
  })

  it('the dialog ends on a browser that updated; never on silent ones only', () => {
    const items = [device('a', BUNDLED), device('b', '0.1.0', { last_seen: NOW_S - 3 * DAY })]
    expect(dialogEnd(['a', 'b'], items, BUNDLED)).toBe('updated')
    expect(dialogEnd(['b'], items, BUNDLED)).toBeNull()
    expect(dialogEnd(['c'], items, BUNDLED)).toBe('gone')
  })
})

// ------------------------------------------------------------------ the dialog

describe('the case of the report: two "Chrome — macOS", one updates, the other never talks', () => {
  it('"Extension updated" with OK as soon as the real one reports; the other stays listed with Disconnect', async () => {
    const view = await mountHome()
    click(stripAction(view.container))
    await until(() => go(view.container))
    // both listed before the click, each with when it was last seen
    const real = rowIn(dialog(view.container), REAL)
    const orphan = rowIn(dialog(view.container), ORPHAN)
    expect(real?.textContent).toContain('Chrome — macOS')
    expect(orphan?.textContent).toContain('Chrome — macOS')
    const seen = (row: HTMLElement | null) => row?.querySelector('[data-part="ext-update-seen"]')?.textContent
    expect(seen(real)).toBe(L('update_banner.seen', { when: formatRelative(NOW_S - 20, NOW_S * 1000, 'en') }))
    expect(seen(orphan)).toBe(L('update_banner.seen', { when: formatRelative(NOW_S - 3 * DAY, NOW_S * 1000, 'en') }))
    expect(seen(real)).not.toBe(seen(orphan))

    click(go(view.container))
    await until(() => phaseOf(view.container) === 'reload')
    // right after the click: the orphan has not talked since and is not alive
    await until(() => rowIn(dialog(view.container), ORPHAN)?.getAttribute('data-state') === 'silent')
    expect(rowIn(dialog(view.container), ORPHAN)?.textContent).toContain(L('update_banner.silent'))
    expect(rowIn(dialog(view.container), ORPHAN)?.querySelector('[data-part="ext-update-disconnect"]')?.textContent).toBe(L('devices.revoke'))
    expect(rowIn(dialog(view.container), REAL)?.getAttribute('data-state')).toBe('waiting')

    realReloads()
    await advance(RELOAD_POLL_MS + 10)
    await until(() => phaseOf(view.container) === 'done')
    expect(phaseOf(view.container)).toBe('done')
    expect(dialog(view.container)?.textContent).toContain(L('pair.setup.updated_title'))
    expect(inDialog(view.container, '[data-part="ext-update-ok"]')).not.toBeNull()
    expect(rowIn(dialog(view.container), REAL)?.getAttribute('data-state')).toBe('updated')
    expect(rowIn(dialog(view.container), REAL)?.textContent).toContain(L('update_banner.row_updated', { version: BUNDLED }))
    expect(rowIn(dialog(view.container), ORPHAN)?.getAttribute('data-state')).toBe('silent')
    expect(rowIn(dialog(view.container), ORPHAN)?.querySelector('[data-part="ext-update-disconnect"]')).not.toBeNull()

    // never "another folder" for the one that did not answer, however long
    await advance(3 * 60_000)
    expect(phaseOf(view.container)).toBe('done')
    expect(view.text()).not.toContain(L('update_banner.loads_other_folder', { browser: 'Google Chrome' }))
    expect(revokes()).toHaveLength(0) // nothing disconnects by itself

    // OK: the strip keeps a calm line for the orphan, with Disconnect and no deadline
    click(inDialog(view.container, '[data-part="ext-update-ok"]'))
    await until(() => !dialog(view.container))
    expect(dialog(view.container)).toBeNull()
    expect(strips(view.container)).toHaveLength(1)
    const line = calm(view.container)
    expect(line).not.toBeNull()
    expect(line?.querySelector('[data-part="banner"]')?.hasAttribute('data-strong')).toBe(false)
    expect(rowIn(line, ORPHAN)?.textContent).toContain(L('update_banner.silent'))
    expect(rowIn(line, REAL)).toBeNull()
    expect(view.text()).not.toContain(L('update_banner.loads_other_folder', { browser: 'Google Chrome' }))
    await advance(3 * 60_000)
    expect(rowIn(calm(view.container), ORPHAN)).not.toBeNull()
    expect(revokes()).toHaveLength(0)
  })

  it('a browser that answered with the old copy keeps the Reload step, with the other-folder help under it; the silent one stays silent', async () => {
    const view = await mountHome()
    await openAndUpdate(view.container)
    devices = devices.map((d) => (d.id === REAL ? { ...d, last_seen: NOW_S + 40 } : d))
    await advance(OTHER_FOLDER_HELP_AFTER_MS + RELOAD_POLL_MS)
    await until(() => inDialog(view.container, '[data-part="ext-update-other-folder"]'))
    expect(phaseOf(view.container)).toBe('reload')
    expect(inDialog(view.container, '[data-part="ext-update-other-folder"]')?.textContent).toContain(L('update_banner.other_folder_if', { browser: 'Google Chrome' }))
    expect(inDialog(view.container, '[data-part="ext-update-path"]')?.textContent).toBe(PATH)
    expect(rowIn(dialog(view.container), REAL)?.getAttribute('data-state')).toBe('waiting')
    expect(rowIn(dialog(view.container), REAL)?.querySelector('[data-part="ext-update-note"]')).toBeNull()
    expect(rowIn(dialog(view.container), REAL)?.querySelector('[data-part="ext-update-disconnect"]')).toBeNull()
    expect(rowIn(dialog(view.container), ORPHAN)?.getAttribute('data-state')).toBe('silent')
  })

  it('only silent browsers left, none updated: no "updated" claim, the dialog keeps waiting', async () => {
    devices = [device(ORPHAN, '0.1.0', { last_seen: NOW_S - 3 * DAY })]
    const view = await mountHome()
    await openAndUpdate(view.container)
    await advance(3 * 60_000)
    expect(phaseOf(view.container)).toBe('reload')
    expect(rowIn(dialog(view.container), ORPHAN)?.getAttribute('data-state')).toBe('silent')
  })
})

describe('Disconnect', () => {
  it('from the dialog: revokes that browser through the same route as Manage, and the line goes away', async () => {
    const view = await mountHome()
    await openAndUpdate(view.container)
    await until(() => rowIn(dialog(view.container), ORPHAN)?.querySelector('[data-part="ext-update-disconnect"]'))
    const button = rowIn(dialog(view.container), ORPHAN)!.querySelector<HTMLElement>('[data-part="ext-update-disconnect"]')
    expect(button?.getAttribute('aria-label')).toBe(L('devices.revoke_label', { name: 'Chrome — macOS' }))
    click(button)
    expect(rowIn(dialog(view.container), ORPHAN)).toBeNull() // at once
    await flush(5)
    expect(revokes()).toHaveLength(1)
    expect(revokes()[0].path).toBe(`/devices/${ORPHAN}/revoke`)
    await advance(RELOAD_POLL_MS + 10)
    expect(rowIn(dialog(view.container), ORPHAN)).toBeNull()
    expect(rowIn(dialog(view.container), REAL)).not.toBeNull()
    // the real one updates: done, and nothing is left on the strip
    realReloads()
    await advance(RELOAD_POLL_MS + 10)
    await until(() => phaseOf(view.container) === 'done')
    click(inDialog(view.container, '[data-part="ext-update-ok"]'))
    await until(() => !dialog(view.container))
    expect(strip(view.container)).toBeNull()
  })

  it('from the strip\'s calm line', async () => {
    const view = await mountHome()
    await openAndUpdate(view.container)
    realReloads()
    await advance(RELOAD_POLL_MS + 10)
    await until(() => phaseOf(view.container) === 'done')
    click(inDialog(view.container, '[data-part="ext-update-ok"]'))
    await until(() => calm(view.container))
    click(rowIn(calm(view.container), ORPHAN)!.querySelector('[data-part="ext-update-disconnect"]'))
    await flush(5)
    expect(revokes().map((c) => c.path)).toEqual([`/devices/${ORPHAN}/revoke`])
    await advance(RELOAD_POLL_MS + 10)
    expect(strip(view.container)).toBeNull()
  })

  it('a failed disconnect brings the line back, with the error', async () => {
    routes['POST /devices/{id}/revoke'] = () => {
      throw { code: 'internal', message: 'x' }
    }
    const view = await mountHome()
    await openAndUpdate(view.container)
    await until(() => rowIn(dialog(view.container), ORPHAN)?.querySelector('[data-part="ext-update-disconnect"]'))
    click(rowIn(dialog(view.container), ORPHAN)!.querySelector('[data-part="ext-update-disconnect"]'))
    await until(() => inDialog(view.container, '[data-part="ext-update-disconnect-failed"]'))
    expect(inDialog(view.container, '[data-part="ext-update-disconnect-failed"]')?.textContent).toBe(L('devices.revoke_failed', { name: 'Chrome — macOS' }))
    expect(rowIn(dialog(view.container), ORPHAN)).not.toBeNull()
  })
})

// ------------------------------------------------------------------ the strip

describe('the strip', () => {
  it('asks for the step in full amber: bold title, the action as a solid button', async () => {
    const view = await mountHome()
    const banner = strip(view.container)?.querySelector<HTMLElement>('[data-part="banner"]')
    expect(banner?.getAttribute('data-strong')).toBe('true')
    expect(banner?.getAttribute('data-tone')).toBe('warning')
    expect(banner?.querySelector(`strong.${cx('banner-title')}`)?.textContent).toBe(L('update_banner.title'))
    expect(stripAction(view.container)?.getAttribute('data-variant')).toBe('default')
  })

  it('a folder already updated (an earlier session) and a browser that is not alive: the calm line, no offer', async () => {
    installed = BUNDLED
    devices = [device(ORPHAN, '0.1.0', { last_seen: NOW_S - 3 * DAY }), device(REAL, BUNDLED, { last_seen: NOW_S - 20 })]
    const { HomePage } = await import('../pages/home')
    const view = render(<HomePage />)
    await until(() => calm(view.container))
    expect(stripAction(view.container)).toBeNull()
    expect(rowIn(calm(view.container), ORPHAN)?.textContent).toContain(L('update_banner.silent'))
  })

  it('PT-BR', async () => {
    sdkMock.locale.set('pt-BR')
    installed = BUNDLED
    devices = [device(ORPHAN, '0.1.0', { last_seen: NOW_S - 3 * DAY })]
    const { HomePage } = await import('../pages/home')
    const view = render(<HomePage />)
    await until(() => calm(view.container))
    expect(calm(view.container)?.textContent).toContain(P('update_banner.silent'))
    expect(calm(view.container)?.textContent).toContain(P('devices.revoke'))
  })
})

describe('one place decides the strip: above every tab, once', () => {
  const Dummy = (key: string) => () => (
    <div data-testid={key}>
      <p>{key}</p>
    </div>
  )

  it('Subscriptions, Manage, Cleanup and Watch: one strip, under the header, outside the tab', async () => {
    setSectionGuard('watch', () => true)
    $nav.set([{ section: 'home', detail: null }])
    const sections = { home: Dummy('home'), manage: Dummy('manage'), cleanup: Dummy('cleanup'), watch: Dummy('watch') }
    const view = render(<ShellPage sections={sections} />)
    await until(() => strip(view.container))
    for (const key of [...PAGE_SECTIONS, 'watch' as const]) {
      act(() => showSection(key))
      await flush(2)
      expect(view.container.querySelector(`[data-testid="${key}"]`)).not.toBeNull()
      expect(strips(view.container)).toHaveLength(1)
      const holder = view.container.querySelector('[data-part="shell-strip"]')
      expect(holder?.parentElement?.getAttribute('data-part')).toBe('shell')
      expect(holder?.previousElementSibling?.getAttribute('data-part')).toBe('section-nav')
      expect(strip(view.container)?.closest('[data-part="shell-section"]')).toBeNull()
    }
  })

  it('the real tabs inside the shell never draw a second one', async () => {
    const { HomePage } = await import('../pages/home')
    const { ManagePage } = await import('../pages/manage')
    const { CleanupPage } = await import('../pages/cleanup')
    routes['GET /cleanup'] = { scan: null, channels: {} }
    routes['GET /queue'] = { items: [], pending: 0 }
    $nav.set([{ section: 'home', detail: null }])
    const view = render(<ShellPage sections={{ home: HomePage, manage: ManagePage, cleanup: CleanupPage }} />)
    await until(() => strip(view.container))
    for (const key of ['manage', 'cleanup', 'home'] as const) {
      act(() => showSection(key))
      await flush(5)
      expect(strips(view.container)).toHaveLength(1)
      expect(view.container.querySelector('[data-part="page-banner"] [data-part="ext-update"]')).toBeNull()
    }
    // and the dialog is one too
    click(stripAction(view.container))
    await until(() => dialog(view.container))
    expect(view.container.ownerDocument.querySelectorAll('[data-part="ext-update-dialog"]')).toHaveLength(1)
  })
})

describe('the new texts', () => {
  it('both languages', () => {
    expect(L('update_banner.title')).toBe('Extension update')
    expect(P('update_banner.title')).toBe('Atualização da extensão')
    expect(L('update_banner.silent')).toBe("Didn't respond. If it's closed: when you open it, press Reload on the HermesTube card.")
    expect(P('update_banner.silent')).toBe('Não respondeu. Se estiver fechado: quando abrir, aperte Recarregar no cartão do HermesTube.')
    expect(L('update_banner.row_updated', { version: BUNDLED })).toBe('Updated (0.2.0)')
    expect(P('update_banner.row_updated', { version: BUNDLED })).toBe('Atualizado (0.2.0)')
    expect(L('update_banner.browsers_label')).toBe('Browsers')
    expect(P('update_banner.browsers_label')).toBe('Navegadores')
  })
})
