// Updating the browser extension: show first, then take the person to the browser.
//   - The strip at the top of Subscriptions, Manage and Cleanup only opens a dialog: the Reload drawing and the steps,
//     nothing written or opened yet. Closing it there changes nothing.
//   - "Update and open {browser}" is the one click that rewrites the files and opens only the Extensions page
//     (`open_folder: false`); the drawing stays on screen, with a link that opens the page again.
//   - The dialog follows the browser: once it reports the new version (the same `GET /devices` read the strip uses),
//     it says "Extension updated" and stays open with an OK button; the strip goes away with it. OK closes it.
//   - The cases the strip handles stay in the dialog: still the old version (another folder, with the path to copy),
//     a folder that is not ours, an error with "Try again". A window connected to a Hermes on another computer gets no
//     dialog.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Device, ExtensionSetupResult, ExtensionSetupStatus, StatusResponse, Tab, TabRules } from '../../shared/api-types'
import { PLUGIN_ID } from '../../shared/ids'
import { setPluginContext } from '../lib/ctx'
import { $dialogStack } from '../lib/dialogs'
import { $extUpdateDialog, $extUpdateRun, RELOAD_POLL_MS, OTHER_FOLDER_HELP_AFTER_MS } from '../lib/ext-update'
// the pages load with the file, not inside a test: a cold import of a whole page on a busy machine counted against the
// first test's budget and timed it out
import { CleanupPage } from '../pages/cleanup'
import { HomePage } from '../pages/home'
import { ManagePage } from '../pages/manage'
import { registerLocales } from './locales'
import { restScope } from '../lib/rest'
import { $windowVisible } from '../lib/status'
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

function rules(include: Partial<TabRules['include']>): TabRules {
  return {
    include: { folders: [], tags: [], channels: [], themes: [], lenses: [], all: false, favorites: false, ...include },
    exclude: { folders: [], tags: [], channels: [], shorts: false },
    filters: { only_new: true, per_channel: null, min_s: null, max_s: null },
    mode: 'fresh'
  } as TabRules
}
const TABS: Tab[] = [{ id: 'all-new', name: 'All new', kind: 'mixed', rules: rules({ all: true }), icon: null, filters: {}, sort: 0, builtin: true }]

type Route = unknown | ((body: unknown) => unknown)
let routes: Record<string, Route>
let devices: Device[]

function backend() {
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

const posts = () => sdkMock.restCalls.filter((c) => String(c.opts?.method ?? 'GET') === 'POST' && c.path.startsWith('/extension/setup'))
const strip = (root: ParentNode) => root.querySelector<HTMLElement>('[data-part="ext-update"]')
const stripAction = (root: ParentNode) => strip(root)?.querySelector<HTMLElement>('[data-part="banner-action"]') ?? null
const dialog = (root: ParentNode) => root.querySelector<HTMLElement>('[data-part="ext-update-dialog"]')
const phaseOf = (root: ParentNode) => dialog(root)?.getAttribute('data-phase') ?? null
const inDialog = (root: ParentNode, sel: string) => dialog(root)?.querySelector<HTMLElement>(sel) ?? null
const go = (root: ParentNode) => inDialog(root, '[data-part="ext-update-go"]')
const reloadArt = (root: ParentNode) => inDialog(root, 'svg[data-part="ext-art"][data-art="reload"]')
const dismiss = (root: ParentNode) => dialog(root)?.closest('[data-slot="dialog"]')?.querySelector<HTMLElement>('[data-slot="dialog-dismiss"]') ?? null
const hostAny = host as unknown as Record<string, unknown>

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
  sdkMock.locale.set('en')
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})


async function mountHome() {
  const view = render(<HomePage />)
  await flush(15)
  await until(() => stripAction(view.container))
  return view
}

/** The strip's button: opens the dialog (waits for it). */
async function openDialog(root: ParentNode) {
  click(stripAction(root))
  await until(() => go(root))
}

async function update(root: ParentNode) {
  click(go(root))
  await flush(10)
  await until(() => phaseOf(root) !== 'busy')
}

describe('the strip only opens the dialog', () => {
  it('first click: the Reload drawing and the steps; nothing written, nothing opened', async () => {
    const view = await mountHome()
    expect(stripAction(view.container)?.textContent).toBe(L('update_banner.other_way'))
    await openDialog(view.container)
    expect(phaseOf(view.container)).toBe('offer')
    expect(dialog(view.container)?.textContent).toContain(L('update_banner.offer', { name: 'Chrome — macOS', bundled: BUNDLED }))
    expect(dialog(view.container)?.textContent).toContain(L('pair.setup.step_reload', { browser: 'Google Chrome' }))
    const art = reloadArt(view.container)
    expect(art).not.toBeNull()
    expect(art?.getAttribute('aria-label')).toBe(L('pair.setup.art.reload_label'))
    expect(go(view.container)?.textContent).toContain(L('pair.setup.update_open', { browser: 'Google Chrome' }))
    await advance(10 * 60_000)
    expect(posts()).toHaveLength(0)
    expect(phaseOf(view.container)).toBe('offer')
  })

  it('closing it before the second click changes nothing', async () => {
    const view = await mountHome()
    await openDialog(view.container)
    click(dismiss(view.container))
    await flush(5)
    expect(dialog(view.container)).toBeNull()
    expect(strip(view.container)?.getAttribute('data-phase')).toBe('offer')
    expect(posts()).toHaveLength(0)
  })
})

// D-13: with the dialog open, the strip behind it only sums up what is wrong. The steps, the drawing and the buttons
// live in the dialog alone, so the person never reads two instructions at once
describe('while the dialog is open the strip only sums up', () => {
  const art = (root: ParentNode) => strip(root)?.querySelector('svg[data-part="ext-art"]') ?? null
  it('before the write: no "Open the extension and click Update", no button; closing brings them back', async () => {
    const view = await mountHome()
    expect(strip(view.container)?.textContent).toContain(L('update_banner.self'))
    await openDialog(view.container)
    expect(strip(view.container)?.getAttribute('data-summary')).toBe('true')
    expect(strip(view.container)?.textContent).toContain(L('update_banner.offer', { name: 'Chrome — macOS', bundled: BUNDLED }))
    expect(strip(view.container)?.textContent).not.toContain(L('update_banner.self'))
    expect(stripAction(view.container)).toBeNull()
    click(dismiss(view.container))
    await flush(5)
    expect(strip(view.container)?.getAttribute('data-summary')).toBeNull()
    expect(strip(view.container)?.textContent).toContain(L('update_banner.self'))
    expect(stripAction(view.container)).not.toBeNull()
  })

  it('after the write: the Reload step and its drawing only in the dialog', async () => {
    const view = await mountHome()
    await openDialog(view.container)
    await update(view.container)
    expect(phaseOf(view.container)).toBe('reload')
    expect(strip(view.container)?.textContent).not.toContain(L('pair.setup.step_reload', { browser: 'Google Chrome' }))
    expect(art(view.container)).toBeNull()
    expect(stripAction(view.container)).toBeNull()
    expect(dialog(view.container)?.textContent).toContain(L('pair.setup.step_reload', { browser: 'Google Chrome' }))
    click(dismiss(view.container))
    await flush(5)
    expect(strip(view.container)?.textContent).toContain(L('pair.setup.step_reload', { browser: 'Google Chrome' }))
    expect(art(view.container)).not.toBeNull()
  })
})

describe('the second click updates and opens only the Extensions page', () => {
  it('one POST with open_folder false; the drawing stays; a link opens the page again', async () => {
    const view = await mountHome()
    await openDialog(view.container)
    click(go(view.container))
    click(go(view.container)) // a second click while the first is on its way does nothing
    await flush(10)
    await until(() => phaseOf(view.container) === 'reload')
    expect(posts()).toHaveLength(1)
    expect(posts()[0].opts?.body).toEqual({ browser: 'chrome', open_folder: false })
    expect(phaseOf(view.container)).toBe('reload')
    expect(reloadArt(view.container)).not.toBeNull()
    expect(dialog(view.container)?.textContent).toContain(L('pair.setup.step_updated', { version: BUNDLED }))
    const reopen = inDialog(view.container, '[data-part="ext-update-reopen"]')
    expect(reopen?.textContent).toContain(L('pair.setup.reopen'))
    click(reopen)
    await flush(10)
    expect(posts()).toHaveLength(2)
    expect(posts()[1].opts?.body).toEqual({ browser: 'chrome', open_folder: false })
    expect(phaseOf(view.container)).toBe('reload')
  })

  it('the browser reports the new version: "Extension updated" with OK, it stays open; the strip goes away; OK closes', async () => {
    const view = await mountHome()
    await openDialog(view.container)
    await update(view.container)
    expect(phaseOf(view.container)).toBe('reload')
    devices = [device('d1', BUNDLED)]
    await advance(RELOAD_POLL_MS + 10)
    await until(() => phaseOf(view.container) === 'done')
    expect(phaseOf(view.container)).toBe('done')
    expect(dialog(view.container)?.textContent).toContain(L('pair.setup.updated_title'))
    // an older number: the end names the new version, not "the files"
    expect(dialog(view.container)?.textContent).toContain(L('pair.setup.step_updated', { version: BUNDLED }))
    expect(dialog(view.container)?.textContent).not.toContain(L('pair.setup.step_restored', { version: BUNDLED }))
    expect(strip(view.container)).toBeNull()
    await advance(5 * 60_000)
    expect(phaseOf(view.container)).toBe('done') // never closes by itself
    const ok = inDialog(view.container, '[data-part="ext-update-ok"]')
    expect(ok?.textContent).toBe(L('pair.setup.ok'))
    click(ok)
    await flush(5)
    expect(dialog(view.container)).toBeNull()
    expect(strip(view.container)).toBeNull()
    expect(posts()).toHaveLength(1)
  })

  it('closed after the second click: the strip stays on "One step left"', async () => {
    const view = await mountHome()
    await openDialog(view.container)
    await update(view.container)
    click(dismiss(view.container))
    await flush(5)
    expect(dialog(view.container)).toBeNull()
    expect(strip(view.container)?.getAttribute('data-phase')).toBe('reload')
    expect(strip(view.container)?.textContent).toContain(L('update_banner.updated'))
  })

  it('the version arrives with the dialog closed: the strip goes away, no dialog comes back', async () => {
    const view = await mountHome()
    await openDialog(view.container)
    await update(view.container)
    click(dismiss(view.container))
    await flush(5)
    devices = [device('d1', BUNDLED)]
    await advance(RELOAD_POLL_MS + 10)
    await flush(5)
    expect(strip(view.container)).toBeNull()
    expect(dialog(view.container)).toBeNull()
  })

  it('the Extensions page did not open: its address, to type', async () => {
    routes['POST /extension/setup'] = () => result({ opened: { extensions_page: false, folder: false }, open_problem: 'failed' })
    const view = await mountHome()
    await openDialog(view.container)
    await update(view.container)
    expect(dialog(view.container)?.textContent).toContain(L('pair.setup.open_yourself'))
    expect(dialog(view.container)?.textContent).toContain('chrome://extensions/')
  })
})

describe('the cases the strip handles, in the dialog', () => {
  it('still the old copy a while later: the Reload step stays, with the other-folder help and the path to copy; no second write', async () => {
    const view = await mountHome()
    await openDialog(view.container)
    await update(view.container)
    devices = [device('d1', '0.1.0', { last_seen: NOW_S + 40 })]
    await advance(OTHER_FOLDER_HELP_AFTER_MS + RELOAD_POLL_MS)
    await until(() => inDialog(view.container, '[data-part="ext-update-other-folder"]'))
    expect(phaseOf(view.container)).toBe('reload')
    expect(dialog(view.container)?.textContent).toContain(L('pair.setup.step_reload', { browser: 'Google Chrome' }))
    expect(dialog(view.container)?.textContent).toContain(L('update_banner.other_folder_if', { browser: 'Google Chrome' }))
    expect(dialog(view.container)?.textContent).not.toContain(L('update_banner.loads_other_folder', { browser: 'Google Chrome' }))
    expect(inDialog(view.container, '[data-part="ext-update-path"]')?.textContent).toBe(PATH)
    expect(inDialog(view.container, '[data-slot="copy-button"]')?.getAttribute('data-text')).toBe(PATH)
    await advance(10 * 60_000)
    expect(posts()).toHaveLength(1)
  })

  it('the folder did not exist: says the browser loads another folder, with the path', async () => {
    routes['POST /extension/setup'] = () => result({ action: 'installed', opened: { extensions_page: true, folder: false } })
    const view = await mountHome()
    await openDialog(view.container)
    await update(view.container)
    expect(phaseOf(view.container)).toBe('other_folder')
    expect(inDialog(view.container, '[data-part="ext-update-path"]')?.textContent).toBe(PATH)
  })

  it('a folder that is not ours: explains, with the path', async () => {
    routes['POST /extension/setup'] = () => {
      throw { code: 'conflict', message: 'x', reason: 'not_ours' }
    }
    const view = await mountHome()
    await openDialog(view.container)
    await update(view.container)
    expect(phaseOf(view.container)).toBe('not_ours')
    expect(dialog(view.container)?.textContent).toContain(L('pair.setup.not_ours_title'))
    expect(inDialog(view.container, '[data-part="ext-update-path"]')?.textContent).toBe(PATH)
  })

  it('the write failed: says so; "Try again" sends one more POST only on that click', async () => {
    routes['POST /extension/setup'] = () => {
      throw { code: 'internal', message: 'disk /secret', reason: 'write_failed' }
    }
    const view = await mountHome()
    await openDialog(view.container)
    await update(view.container)
    expect(phaseOf(view.container)).toBe('error')
    expect(dialog(view.container)?.textContent).toContain(L('pair.setup.error_title'))
    expect(dialog(view.container)?.textContent).not.toContain('/secret')
    await advance(60_000)
    expect(posts()).toHaveLength(1)
    routes['POST /extension/setup'] = () => result()
    const retry = inDialog(view.container, '[data-part="banner-action"]')
    expect(retry?.textContent).toBe(enCommon.retry)
    click(retry)
    await flush(10)
    await until(() => phaseOf(view.container) === 'reload')
    expect(posts()).toHaveLength(2)
    expect(posts()[1].opts?.body).toEqual({ browser: 'chrome', open_folder: false })
  })

  it('an error left on the strip: its button opens the dialog, no POST by itself', async () => {
    routes['POST /extension/setup'] = () => {
      throw { code: 'internal', message: 'disk' }
    }
    const view = await mountHome()
    await openDialog(view.container)
    await update(view.container)
    click(dismiss(view.container))
    await flush(5)
    expect(strip(view.container)?.getAttribute('data-phase')).toBe('error')
    click(stripAction(view.container))
    await until(() => dialog(view.container))
    expect(phaseOf(view.container)).toBe('error')
    expect(posts()).toHaveLength(1)
  })

  it('a window connected to a Hermes on another computer: no dialog, nothing acts on that computer', async () => {
    hostAny.connections = () => Promise.resolve([{ id: 'conn-2', kind: 'remote', label: 'Studio Mac', primary: true, tokenSet: true, tokenPreview: null }])
      $extUpdateDialog.set({ scope: restScope(), done: false })
    const view = render(<HomePage />)
    await flush(15)
    expect(dialog(view.container)).toBeNull()
    expect(strip(view.container)).toBeNull()
    await advance(60_000)
    expect(posts()).toHaveLength(0)
  })

  it('PT-BR: the dialog speaks Portuguese', async () => {
    sdkMock.locale.set('pt-BR')
    const view = await mountHome()
    await openDialog(view.container)
    expect(go(view.container)?.textContent).toContain(P('pair.setup.update_open', { browser: 'Google Chrome' }))
    expect(reloadArt(view.container)?.getAttribute('aria-label')).toBe(P('pair.setup.art.reload_label'))
  })

  it('PT-BR: the end for an older number names the new version', async () => {
    sdkMock.locale.set('pt-BR')
    const view = await mountHome()
    await openDialog(view.container)
    await update(view.container)
    devices = [device('d1', BUNDLED)]
    await advance(RELOAD_POLL_MS + 10)
    await until(() => phaseOf(view.container) === 'done')
    expect(dialog(view.container)?.textContent).toContain(P('pair.setup.updated_title'))
    expect(dialog(view.container)?.textContent).toContain(P('pair.setup.step_updated', { version: BUNDLED }))
    expect(dialog(view.container)?.textContent).not.toContain(P('pair.setup.step_restored', { version: BUNDLED }))
  })
})

describe('the same dialog from Manage and Cleanup', () => {
  it('Manage', async () => {
    routes['GET /channels'] = { items: [], total: 0 }
    routes['GET /folders'] = { items: [] }
    routes['GET /tags'] = { items: [] }
    const view = render(<ManagePage />)
    await flush(15)
    await until(() => stripAction(view.container))
    await openDialog(view.container)
    expect(posts()).toHaveLength(0)
    await update(view.container)
    expect(posts()).toHaveLength(1)
    expect(phaseOf(view.container)).toBe('reload')
  })

  it('Cleanup', async () => {
    routes['GET /cleanup'] = { scan: null, channels: {} }
    routes['GET /queue'] = { items: [], pending: 0 }
    routes['GET /channels'] = { items: [], total: 0 }
    const view = render(<CleanupPage />)
    await flush(15)
    await until(() => stripAction(view.container))
    await openDialog(view.container)
    expect(posts()).toHaveLength(0)
    await update(view.container)
    expect(posts()).toHaveLength(1)
  })
})

describe('the new texts', () => {
  it('both languages, as approved', () => {
    expect(L('pair.setup.update_open', { browser: 'Google Chrome' })).toBe('Update and open Google Chrome')
    expect(P('pair.setup.update_open', { browser: 'Google Chrome' })).toBe('Atualizar e abrir o Google Chrome')
    expect(L('pair.setup.open_action', { browser: 'Brave' })).toBe('Open Brave and the folder')
    expect(P('pair.setup.open_action', { browser: 'Brave' })).toBe('Abrir o Brave e a pasta')
    expect(L('pair.setup.updated_title')).toBe('Extension updated')
    expect(P('pair.setup.updated_title')).toBe('Extensão atualizada')
    expect(L('pair.setup.ok')).toBe('OK')
    expect(P('pair.setup.ok')).toBe('OK')
  })

  it.each(['step_open', 'step_update'])('pair.setup.%s exists in en and pt-BR, translated, without placeholders left', (k) => {
    const vars = { browser: 'Google Chrome', version: BUNDLED }
    const en = L(`pair.setup.${k}`, vars)
    const pt = P(`pair.setup.${k}`, vars)
    expect(pt).not.toBe(en)
    for (const s of [en, pt]) expect(s).not.toMatch(/\{\w+\}/)
  })
})
