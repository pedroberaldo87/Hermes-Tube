// Shared by the update-strip tests (ext-update-*.test.tsx): a fake backend whose devices, folder and write answer each
// test changes, the clock set at `NOW_S`, Subscriptions mounted with the strip, and the selectors of the strip and its
// dialog. Not a test file itself.
import { afterEach, beforeEach, vi } from 'vitest'
import type { Device, ExtensionBrowser, ExtensionSetupRequest, ExtensionSetupResult, ExtensionSetupStatus, StatusResponse, Tab, TabRules } from '../../shared/api-types'
import { PLUGIN_ID } from '../../shared/ids'
import { setPluginContext } from '../lib/ctx'
import { $dialogStack } from '../lib/dialogs'
import { $extUpdateDialog, $extUpdateRun } from '../lib/ext-update'
import { $windowVisible } from '../lib/status'
import enOnboarding from '../locales/en/onboarding.json'
import ptOnboarding from '../locales/pt-BR/onboarding.json'
import { textOf } from './fake-rest'
import { registerLocales } from './locales'
import { click, flush, render, type RenderResult, until } from './render'
import { createMockCtx, host, sdkMock } from './sdk-mock'

export const L = (key: string, vars?: Record<string, string | number>) => textOf(enOnboarding, key, vars)
export const P = (key: string, vars?: Record<string, string | number>) => textOf(ptOnboarding, key, vars)

export const NOW_S = 1_762_700_000
export const SHIPPED_VERSION = '0.2.1'
export const OLDER = '0.2.0'
/** The files Hermes ships, and other files under the same number. */
export const SHIPPED = 'c0ffee00'.repeat(8)
export const OTHER = '5eed'.repeat(16)
export const PATH = '/home-folder/ana/HermesTube Extension'
export const CHROME: ExtensionBrowser = { key: 'chrome', name: 'Google Chrome', extensions_url: 'chrome://extensions/', sandbox: null, app_id: null, folder_visible: true }
export const BRAVE: ExtensionBrowser = { key: 'brave', name: 'Brave', extensions_url: 'brave://extensions/', sandbox: null, app_id: null, folder_visible: true }

/** A paired browser: `version` `null` = an extension that reports none (the first ones). */
export function device(id: string, name: string, version: string | null, build: string | null, lastSeen: number, extra: Partial<Device> = {}): Device {
  return { id, name, created_at: NOW_S - 30 * 86_400, last_seen: lastSeen, revoked_at: null, origin: null, ext_version: version, ext_build: build, ...extra }
}

export function serverStatus(): StatusResponse {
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

/** The folder Hermes keeps: `files` = it holds the files Hermes ships (not only their number). */
export interface Folder {
  version: string | null
  files: boolean
}

export interface FakeBackend {
  devices: Device[]
  folder: Folder
  browsers: ExtensionBrowser[]
  /** What `POST /extension/setup` answers; by default the files are written (`updated`), or already there (`unchanged`). */
  post: (body: ExtensionSetupRequest) => ExtensionSetupResult
}

export const fake: FakeBackend = { devices: [], folder: { version: OLDER, files: true }, browsers: [CHROME], post: defaultPost }

export function setupStatus(): ExtensionSetupStatus {
  const { version, files } = fake.folder
  const current = version === SHIPPED_VERSION && files
  return {
    state: version === null ? 'not_installed' : current ? 'installed' : 'update_available',
    path: PATH,
    bundled_version: SHIPPED_VERSION,
    bundled_build: SHIPPED,
    installed_version: version,
    platform: 'macos',
    browsers: fake.browsers
  }
}

export function written(action: ExtensionSetupResult['action'], browser: ExtensionBrowser = CHROME): ExtensionSetupResult {
  return { state: 'installed', action, path: PATH, version: SHIPPED_VERSION, build: SHIPPED, opened: { extensions_page: true, folder: false }, open_problem: null, platform: 'macos', browser }
}

/** The real backend's answer: `unchanged` when the folder already holds the shipped files, else it writes them. */
function defaultPost(body: ExtensionSetupRequest): ExtensionSetupResult {
  const browser = fake.browsers.find((b) => b.key === body.browser) ?? fake.browsers[0]
  const was = fake.folder
  fake.folder = { version: SHIPPED_VERSION, files: true }
  return written(was.version === null ? 'installed' : was.version === SHIPPED_VERSION && was.files ? 'unchanged' : 'updated', browser)
}

function backend() {
  const routes: Record<string, (body: unknown) => unknown> = {
    'GET /tabs': () => ({ items: TABS }),
    'GET /status': () => serverStatus(),
    'GET /feed': () => ({ items: [], next_cursor: null, counts: { total: 0, new: 0 } }),
    'GET /devices': () => ({ items: fake.devices.map((d) => ({ ...d })) }),
    'GET /extension/setup': () => setupStatus(),
    'POST /extension/setup': (body) => fake.post(body as ExtensionSetupRequest),
    'GET /playlists': () => ({ items: [] }),
    'GET /demo': () => ({ loaded: false })
  }
  sdkMock.restHandler = (path, opts) => {
    const key = `${String(opts?.method ?? 'GET').toUpperCase()} ${path.split('?')[0]}`
    if (!(key in routes)) return { ok: false, error: { code: 'not_found', message: `no route ${key}` } }
    return Promise.resolve()
      .then(() => routes[key](opts?.body))
      .then((data) => ({ ok: true, data }))
  }
}

const hostAny = host as unknown as Record<string, unknown>

/** beforeEach / afterEach of every update-strip test: fake clock at `NOW_S`, window visible, nothing clicked. */
export function useExtUpdateTest() {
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
    fake.devices = []
    fake.folder = { version: OLDER, files: true }
    fake.browsers = [CHROME]
    fake.post = defaultPost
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
    $windowVisible.set(true)
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })
}

/** The window connected to a Hermes whose computer is not known yet (the host never answers). */
export function placeNeverKnown() {
  hostAny.connections = () => new Promise(() => undefined)
}

// ------------------------------------------------------------------ what is on screen

const q = (root: ParentNode | null | undefined, sel: string) => root?.querySelector<HTMLElement>(sel) ?? null
/** The full strip (a browser has a step left), never the calm line. */
export const strip = (root: ParentNode) => q(root, '[data-part="ext-update"]:not([data-phase="silent"])')
export const calm = (root: ParentNode) => q(root, '[data-part="ext-update"][data-phase="silent"]')
export const stripAction = (root: ParentNode) => q(strip(root), '[data-part="banner-action"]')
export const dialog = (root: ParentNode) => q(root, '[data-part="ext-update-dialog"]')
export const go = (root: ParentNode) => q(dialog(root), '[data-part="ext-update-go"]')
export const reopenInDialog = (root: ParentNode) => q(dialog(root), '[data-part="ext-update-reopen"]')
export const help = (scope: ParentNode | null | undefined) => q(scope, '[data-part="ext-update-other-folder"]')
export const stepOf = (root: ParentNode, id: 'files' | 'reload') => q(dialog(root), `[data-part="steps"] li[data-step="${id}"]`)
export const rowOf = (root: ParentNode, id: string) => q(dialog(root), `[data-part="ext-update-browser"][data-id="${id}"]`)
export const phaseOf = (root: ParentNode) => strip(root)?.getAttribute('data-phase') ?? null
export const dialogPhase = (root: ParentNode) => dialog(root)?.getAttribute('data-phase') ?? null

const callKey = (c: { path: string; opts?: { method?: string } }) => `${String(c.opts?.method ?? 'GET').toUpperCase()} ${c.path.split('?')[0]}`
/** The `POST /extension/setup` sent so far, with their bodies. */
export const posts = () => sdkMock.restCalls.filter((c) => callKey(c) === 'POST /extension/setup')
export const reads = (key: string) => sdkMock.restCalls.filter((c) => callKey(c) === key).length

/** Subscriptions with the strip on screen. */
export async function home(): Promise<RenderResult> {
  const { HomePage } = await import('../pages/home')
  const view = render(<HomePage />)
  await until(() => stripAction(view.container))
  return view
}

/** Subscriptions with nothing to wait for on screen: the reads that decide the strip made and settled. */
export async function homeQuiet(): Promise<RenderResult> {
  const { HomePage } = await import('../pages/home')
  const view = render(<HomePage />)
  await until(() => reads('GET /devices') > 0 && reads('GET /status') > 0)
  return view
}

/** The strip's button, then the dialog's "Update and open {browser}"; the dialog stays open on the Reload step. */
export async function updateThroughDialog(view: RenderResult) {
  click(stripAction(view.container))
  await until(() => go(view.container))
  click(go(view.container))
  await until(() => dialogPhase(view.container) !== 'offer' && dialogPhase(view.container) !== 'busy')
}

/**
 * The full strip, as it reads with the dialog closed: while the dialog is open the strip only sums up (D-13). Closes
 * the dialog, copies the strip, and opens the dialog again where it was; nothing is sent.
 */
export async function closedStrip(view: RenderResult): Promise<HTMLElement | null> {
  const state = $extUpdateDialog.get()
  $extUpdateDialog.set(null)
  await flush(3)
  const copy = (strip(view.container)?.cloneNode(true) as HTMLElement | undefined) ?? null
  $extUpdateDialog.set(state)
  await flush(3)
  return copy
}
