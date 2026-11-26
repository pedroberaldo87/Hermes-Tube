// Preview scenarios of the welcome dialog (the collector's fixed interface): each scenario mounts the
// REAL dialog over a fake `ctx` that answers from the `rest` map (key = contract route, value = the `data` of the
// envelope or a function; throwing `{code, message}` simulates an error) and `rpc`. States that depend on time/sequence
// (code generated, waiting, connected, expired…) come through `initial` (fixed state), so the screenshot does not
// depend on the collector's clock. Only the preview imports this file (outside the bundle).
// Data: real channels and avatars from plugin/data/demo_channels.json; devices and numbers are illustrative.
import { host } from '@hermes/plugin-sdk'
import { type ReactNode, useEffect } from 'react'
import type { Channel, Device, ExtensionBrowser, ExtensionSetupResult, ExtensionSetupStatus, StatusResponse } from '../../../shared/api-types'
import { OnboardingDialog, type OnboardingSeed } from './index'
import type { LinkItem } from './link'
import type { PairState } from './pair'

export type Scenario = {
  id: string
  title: string
  widths?: number[]
  rest?: Record<string, unknown | ((req: { path?: Record<string, string>; query?: Record<string, unknown>; body?: unknown }) => unknown)>
  rpc?: Record<string, unknown | ((params: unknown) => unknown)>
  render: () => ReactNode
}

const WIDTHS = [420, 900]
const nowS = () => Math.floor(Date.now() / 1000)
const CODE = '482913'

// ------------------------------------------------------------------ data

const AVATAR = {
  veritasium: 'https://yt3.googleusercontent.com/7vCbvtCqtjQ3YLgsJt7Y952MQV1sBvhllSCSxHP8_sVZdcPCBrITfhkN2RdyCuwPnsByq-1GoA=s176-c-k-c0x00ffffff-no-rj',
  mkbhd: 'https://yt3.googleusercontent.com/qu4TmIaYUlS41-dJ9gZ7DUR3nilvmB5_11i6OKSdvNnBNiyOusZP1bMN6ICnuxtjFBb6ioKgRQ=s176-c-k-c0x00ffffff-no-rj',
  kurzgesagt: 'https://yt3.googleusercontent.com/ytc/AIdro_n1Ribd7LwdP_qKtqWL3ZDfIgv9M1d6g78VwpHGXVR2Ir4=s176-c-k-c0x00ffffff-no-rj',
  fireship: 'https://yt3.googleusercontent.com/3fPNbkf_xPyCleq77ZhcxyeorY97NtMHVNUbaAON_RBDH9ydL4hJkjxC8x_4mpuopkB8oI7Ct6Y=s176-c-k-c0x00ffffff-no-rj'
}

function channel(id: string, title: string, handle: string, thumb: string): Channel {
  return {
    id,
    title,
    relation: 'followed',
    source: 'link',
    added_at: nowS(),
    handle,
    thumb,
    url: `https://www.youtube.com/${handle}`,
    folder_id: null,
    favorite: false,
    muted: false,
    unsubscribed_at: null,
    last_video_at: null,
    videos_per_week: null,
    shorts_ratio: null,
    ai_note: null,
    tag_ids: []
  }
}

const VERITASIUM = channel('UCHnyfMqiRRG1u-2MsSQLbXA', 'Veritasium', '@veritasium', AVATAR.veritasium)
const KURZGESAGT = channel('UCsXVk37bltHxD1rDPwtNM8Q', 'Kurzgesagt – In a Nutshell', '@kurzgesagt', AVATAR.kurzgesagt)
const FIRESHIP = channel('UCsBjURrPoezykLs9EqgamOA', 'Fireship', '@fireship', AVATAR.fireship)

function device(id: string, name: string, ageS: number, seenS: number | null): Device {
  return { id, name, created_at: nowS() - ageS, last_seen: seenS === null ? null : nowS() - seenS, revoked_at: null, origin: null }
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
    devices_online: 0,
    ext_port: 47615,
    rss_down_since: null,
    rss_fallback_channels: 0,
    ...extra
  }
}

/** Browser preferences as the plugin keeps them (the home options of the next round stay hidden). */
const PREFS = { bar_position: 'left', only_favorites: false, home_enabled: false, home_replaces_youtube: false, updated_at: null }

const REPORT = { channels: 40, folders: 6, tags: 0, tabs: 1, videos: 0, skipped: 0, warnings: [] }

/**
 * `GET /network` as the 0.2.2 contract has it: the stored choice (`bind`), what the server listens on now
 * (`listening`, null while it is down), whether a restart onto the stored choice is still to happen (`pending`), the
 * private IPv4 addresses of this computer and why none can be served (`reason`). The default: this computer only.
 */
function network(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { bind: 'loopback', listening: 'loopback', pending: false, port: 47615, addresses: [{ address: '192.168.0.24' }], reason: '', ...extra }
}

/** Empty backend of someone who just installed (no RPC: `pair.start` falls back to POST /pair/start). The extension
 * folder already holds the copy this plugin ships and the server listens on this computer only. */
function base(extra: Scenario['rest'] = {}): Scenario['rest'] {
  return {
    'GET /extension/setup': SHIPPED,
    'GET /network': network(),
    'POST /network': (req: { body?: unknown }) => {
      const bind = (req.body as { bind?: string } | undefined)?.bind === 'local_network' ? 'local_network' : 'loopback'
      return network({ bind, listening: bind })
    },
    'GET /demo': { loaded: false },
    'GET /devices': { items: [] },
    'GET /channels': { items: [], total: 0 },
    'GET /status': status(),
    'POST /pair/start': () => ({ code: CODE, expires_at: nowS() + 300, port: 47615 }),
    'POST /demo/load': REPORT,
    'POST /demo/clear': REPORT,
    'POST /refresh': { result: 'started' },
    // "In the browser" (shown with a paired browser)
    'GET /prefs/browser': PREFS,
    'PATCH /prefs/browser': (req: { body: unknown }) => ({ ...PREFS, ...(req.body as object), updated_at: nowS() }),
    ...extra
  }
}

const RPC: Scenario['rpc'] = { 'runtime.describe': { capabilities: [] } }

const show = (initial?: OnboardingSeed, step?: 'pair' | 'link' | 'demo') => () => (
  <OnboardingDialog onClose={() => undefined} initial={initial} step={step} />
)

/**
 * Preview only: scrolls the dialog body so every `part` is in view, with "Connected browsers" (the section that holds
 * it) from its top when it fits; the product still opens at the top. At the narrow width that section sits below the
 * fold. The screenshot collector walks every inner scroller and puts it back at the top before the shot, so with
 * `&shot=1` the body is scrolled again each time it comes to rest at the top; in the interactive preview, only once,
 * when the part first shows.
 */
function ScrolledTo({ part, children }: { part: string; children: ReactNode }) {
  useEffect(() => {
    const shot = document.documentElement.dataset.previewShot === 'true'
    let body: HTMLElement | null = null
    let timer: ReturnType<typeof setTimeout> | undefined
    const place = (): boolean => {
      const targets = [...document.querySelectorAll<HTMLElement>(`[data-part="${part}"]`)]
      // a part inside a folded section ("Connect another way") is shown unfolded, as after the click
      for (const t of targets) {
        const fold = t.closest('details')
        if (fold && !fold.open) fold.open = true
      }
      const scroller = targets[0]?.closest<HTMLElement>('[data-part="dialog-body"]')
      if (!targets.length || !scroller) return false
      const box = scroller.getBoundingClientRect()
      const top = Math.min(...targets.map((t) => t.getBoundingClientRect().top))
      const bottom = Math.max(...targets.map((t) => t.getBoundingClientRect().bottom))
      if (top < box.top || bottom > box.bottom) {
        const section = targets[0].closest<HTMLElement>('[data-part="devices"]') ?? targets[0]
        const from = section.getBoundingClientRect().top
        // the section's top, unless that leaves the last part below the fold
        const by = bottom - from + 24 <= box.height ? from - box.top - 12 : bottom - box.bottom + 12
        scroller.scrollTop += by
      }
      if (shot && body !== scroller) {
        body?.removeEventListener('scroll', onScroll)
        body = scroller
        body.addEventListener('scroll', onScroll)
      }
      return true
    }
    function onScroll() {
      clearTimeout(timer)
      timer = setTimeout(() => {
        if (body && body.scrollTop === 0) place()
      }, 250)
    }
    const watch = new MutationObserver(() => {
      if (place()) watch.disconnect()
    })
    if (!place()) watch.observe(document.body, { childList: true, subtree: true })
    return () => {
      watch.disconnect()
      clearTimeout(timer)
      body?.removeEventListener('scroll', onScroll)
    }
  }, [part])
  return <>{children}</>
}

/**
 * Preview only: the window is connected to the Hermes of another computer (\"Studio\" in the Desktop's connection list),
 * as `useGatewayPlace()` reads it. Set before the dialog's first render and taken back when the scenario unmounts.
 */
function OtherComputer({ children }: { children: ReactNode }) {
  // defined on the preview host as the Desktop would (no cast over the typed host: test/sdk-floor.test.ts)
  Object.defineProperty(host, 'connections', {
    configurable: true,
    writable: true,
    value: () =>
      Promise.resolve([
        { id: 'local', kind: 'local', label: 'This device', primary: false, tokenSet: false, tokenPreview: null },
        { id: 'studio', kind: 'remote', label: 'Studio', url: 'https://192.168.0.24:9443', primary: true, tokenSet: true, tokenPreview: null }
      ])
  })
  useEffect(
    () => () => {
      Reflect.deleteProperty(host, 'connections')
    },
    []
  )
  return <>{children}</>
}

const showRemote = (part: string, initial?: OnboardingSeed) => () => (
  <OtherComputer>
    <ScrolledTo part={part}>
      <OnboardingDialog onClose={() => undefined} initial={initial} />
    </ScrolledTo>
  </OtherComputer>
)

const showAt = (part: string, initial?: OnboardingSeed) => () => (
  <ScrolledTo part={part}>
    <OnboardingDialog onClose={() => undefined} initial={initial} />
  </ScrolledTo>
)

const waitingSeed = (leftS: number): OnboardingSeed => ({
  view: 'pair',
  pair: {
    phase: 'waiting',
    code: CODE,
    expiresAt: Date.now() + leftS * 1000,
    issuedAt: Date.now() - (300 - leftS) * 1000,
    baseline: [],
    channelsBefore: 0
  }
})

const CHROME = device('dev_1', 'Chrome — Mac', 20, 4)

// ------------------------------------------------------------------ "Set up the extension" (next to the code)

const EXT_PATH = '/home-folder/ana/HermesTube Extension'
const CHROME_BROWSER: ExtensionBrowser = {
  key: 'chrome',
  name: 'Google Chrome',
  extensions_url: 'chrome://extensions/',
  sandbox: null,
  app_id: null,
  folder_visible: true
}

function setupStatus(extra: Partial<ExtensionSetupStatus> = {}): ExtensionSetupStatus {
  return { state: 'not_installed', path: EXT_PATH, bundled_version: '0.1.0', installed_version: null, platform: 'macos', browsers: [CHROME_BROWSER], ...extra }
}

const SETUP_RESULT: ExtensionSetupResult = {
  state: 'installed',
  action: 'installed',
  path: EXT_PATH,
  version: '0.1.0',
  opened: { extensions_page: true, folder: true },
  open_problem: null,
  platform: 'macos',
  browser: CHROME_BROWSER
}

const OPERA_BROWSER: ExtensionBrowser = { ...CHROME_BROWSER, key: 'opera', name: 'Opera', extensions_url: 'opera://extensions/' }
const OPERA_RESULT: ExtensionSetupResult = { ...SETUP_RESULT, browser: OPERA_BROWSER }

/** The folder already holds the extension this plugin ships (what the connected browsers are compared with). */
const SHIPPED = setupStatus({ state: 'installed', bundled_version: '0.2.0', installed_version: '0.2.0' })

/** The folder still holds an older copy than the one this plugin ships: "Update the files" is still to do. */
const FOLDER_OLDER = setupStatus({ state: 'update_available', bundled_version: '0.2.0', installed_version: '0.1.9' })

/** "Update the files" answered: the folder now holds 0.2.0; the browser still has to reload it. */
const UPDATED_RESULT: ExtensionSetupResult = { ...SETUP_RESULT, action: 'updated', version: '0.2.0' }

/** How long the "reloaded" scenario's browser keeps reporting the older version (under one poll of the list). */
export const RELOAD_AFTER_MS = 1_000

/**
 * A browser that was on an older copy when the files were written and reports the new version `ms` later: the only
 * thing the setup part takes as a Reload. The clock starts at the first read and again after the list was left alone
 * for a while (the scenario was closed and opened again).
 */
function reloadedAfter(ms: number): () => { items: Device[] } {
  let first = 0
  let last = 0
  return () => {
    const now = Date.now()
    if (!first || now - last > IDLE_RESET_MS) first = now
    last = now
    return { items: [{ ...CHROME, ext_version: now - first < ms ? '0.1.9' : '0.2.0' }] }
  }
}
const IDLE_RESET_MS = 5_000

/** The pairing step as most people first see it: the setup part, the live code and one older browser. */
const setupSeed = (extra: Partial<PairState> = {}): OnboardingSeed => {
  const seed = waitingSeed(287)
  return { ...seed, pair: { ...seed.pair, phase: 'waiting', ...extra } }
}

const linkAdded: LinkItem[] = [
  { key: 'a3', input: '@fireship', state: 'pending' },
  { key: 'a2', input: '@kurzgesagt', state: 'late', errorKey: 'link.status.late', channel: null },
  { key: 'a1', input: '@veritasium', state: 'added', channel: VERITASIUM },
  { key: 'a0', input: 'youtube.com/@fireship', state: 'undone', channel: FIRESHIP }
]

const linkErrors: LinkItem[] = [
  {
    key: 'e3',
    input: '@mkbhd',
    state: 'exists',
    errorKey: 'link.status.exists',
    existing: { title: 'Marques Brownlee', thumb: AVATAR.mkbhd, handle: '@mkbhd' }
  },
  { key: 'e2', input: '@channel-that-does-not-exist', state: 'error', errorKey: 'link.errors.not_found', retryable: false },
  { key: 'e1', input: 'https://youtu.be/dQw4w9WgXcQ', state: 'error', errorKey: 'link.errors.youtube_down', retryable: true },
  { key: 'e0', input: '@kurzgesagt', state: 'added', channel: KURZGESAGT, undoFailed: true }
]

// ------------------------------------------------------------------ scenarios

export const scenarios: Scenario[] = [
  {
    id: 'onboarding-initial',
    title: 'Welcome · initial (3 paths)',
    widths: WIDTHS,
    rest: base(),
    rpc: RPC,
    render: show()
  },
  {
    id: 'onboarding-devices',
    title: 'Welcome · with devices and the demo loaded',
    widths: WIDTHS,
    rest: base({
      'GET /extension/setup': SHIPPED,
      'GET /demo': { loaded: true },
      'GET /devices': { items: [CHROME, device('dev_0', 'Brave — Linux', 40 * 86400, 3 * 86400)] }
    }),
    rpc: RPC,
    render: show()
  },
  {
    id: 'onboarding-browser-prefs',
    title: 'Welcome · "In the browser": the bar docked on the right, only favorites on',
    widths: WIDTHS,
    rest: base({
      'GET /extension/setup': SHIPPED,
      'GET /devices': { items: [CHROME] },
      'GET /prefs/browser': { ...PREFS, bar_position: 'right', only_favorites: true, updated_at: nowS() - 600 }
    }),
    rpc: RPC,
    render: show()
  },
  {
    id: 'onboarding-browser-prefs-error',
    title: 'Welcome · "In the browser" could not be read (retry)',
    widths: WIDTHS,
    rest: base({
      'GET /extension/setup': SHIPPED,
      'GET /devices': { items: [CHROME] },
      'GET /prefs/browser': () => {
        throw { code: 'internal', message: 'database is locked' }
      }
    }),
    rpc: RPC,
    render: show()
  },
  {
    id: 'onboarding-browser-prefs-restart',
    title: 'Welcome · "In the browser" after an update with Hermes open (restart Hermes)',
    widths: WIDTHS,
    rest: base({
      'GET /extension/setup': SHIPPED,
      'GET /devices': { items: [CHROME] },
      'GET /prefs/browser': () => {
        throw { code: 'not_found', message: 'unknown route' }
      }
    }),
    rpc: RPC,
    render: showAt('browser-prefs-restart')
  },
  {
    id: 'onboarding-devices-outdated',
    title: 'Welcome · a browser runs an older extension, another does not report its version',
    widths: WIDTHS,
    rest: base({
      'GET /devices': { items: [{ ...CHROME, ext_version: '0.1.9' }, { ...device('dev_0', 'Brave — Linux', 40 * 86400, 3 * 86400), ext_version: null }] },
      'GET /extension/setup': FOLDER_OLDER
    }),
    rpc: RPC,
    render: showAt('device-outdated')
  },
  {
    id: 'onboarding-devices-reload-left',
    title: 'Welcome · the files are updated, the browser has not loaded them yet: only Reload is left',
    widths: WIDTHS,
    rest: base({
      'GET /devices': { items: [{ ...CHROME, ext_version: '0.1.9' }] },
      'GET /extension/setup': SHIPPED
    }),
    rpc: RPC,
    render: showAt('device-outdated')
  },
  {
    id: 'onboarding-devices-error',
    title: 'Welcome · error listing devices',
    widths: WIDTHS,
    rest: base({
      'GET /devices': () => {
        throw { code: 'internal', message: 'database is locked' }
      }
    }),
    rpc: RPC,
    render: show()
  },
  {
    id: 'onboarding-pair-starting',
    title: 'Pairing · loading (code skeleton)',
    widths: WIDTHS,
    rest: base(),
    rpc: RPC,
    render: show({ view: 'pair', pair: { phase: 'starting' } })
  },
  {
    id: 'onboarding-pair-code',
    title: 'Pairing · code generated',
    widths: WIDTHS,
    rest: base(),
    rpc: RPC,
    render: show(waitingSeed(299))
  },
  {
    id: 'onboarding-pair-waiting',
    title: 'Pairing · waiting for the extension (with another device already connected)',
    widths: WIDTHS,
    rest: base({ 'GET /devices': { items: [device('dev_0', 'Brave — Linux', 40 * 86400, 3 * 86400)] } }),
    rpc: RPC,
    render: show(waitingSeed(134))
  },
  {
    id: 'onboarding-pair-syncing',
    title: 'Pairing · connected + reading the subscriptions',
    widths: WIDTHS,
    rest: base({ 'GET /devices': { items: [CHROME] } }),
    rpc: RPC,
    render: show({
      view: 'pair',
      pair: { phase: 'syncing', device: CHROME, syncSince: Date.now() - 8000, baseline: [], channelsBefore: 0 }
    })
  },
  {
    id: 'onboarding-pair-done',
    title: 'Pairing · channels arrived (closes by itself)',
    widths: WIDTHS,
    rest: base({ 'GET /devices': { items: [CHROME] }, 'GET /channels': { items: [], total: 212 } }),
    rpc: RPC,
    render: show({ view: 'pair', pair: { phase: 'done', device: CHROME, total: 212, channelsBefore: 0 } })
  },
  {
    id: 'onboarding-pair-expired',
    title: 'Pairing · code expired',
    widths: WIDTHS,
    rest: base(),
    rpc: RPC,
    render: show({
      view: 'pair',
      pair: { phase: 'expired', code: CODE, expiresAt: Date.now() - 5000, issuedAt: Date.now() - 305_000, baseline: [], channelsBefore: 0 }
    })
  },
  {
    id: 'onboarding-pair-down',
    title: 'Pairing · extension server down (ext_endpoint_down)',
    widths: WIDTHS,
    rest: base({ 'GET /status': status({ ext_endpoint_up: false, ext_port: null }) }),
    rpc: RPC,
    render: show({ view: 'pair', pair: { phase: 'error', error: 'ext_endpoint_down' } })
  },
  {
    id: 'onboarding-pair-reconnect',
    title: 'Pairing · degraded: "open Hermes to reconnect"',
    widths: WIDTHS,
    rest: base({ 'GET /status': status({ ext_endpoint_up: false, ext_port: null }) }),
    rpc: RPC,
    render: show(waitingSeed(212))
  },
  // "Another computer" (GET /network): one scenario per state of the 0.2.2 contract, the section unfolded and in view
  {
    id: 'pair-network-off',
    title: 'Pairing · another computer: off (this computer only), the default',
    widths: WIDTHS,
    rest: base(),
    rpc: RPC,
    render: showAt('pair-network', waitingSeed(287))
  },
  {
    id: 'pair-network-on',
    title: 'Pairing · another computer: on, with the addresses another computer dials',
    widths: WIDTHS,
    rest: base({
      'GET /network': network({ bind: 'local_network', listening: 'local_network', addresses: [{ address: '192.168.0.24' }, { address: '10.0.0.7' }] })
    }),
    rpc: RPC,
    render: showAt('pair-network', waitingSeed(287))
  },
  {
    id: 'pair-network-pending',
    title: 'Pairing · another computer: turned on, the extension server has not restarted on it yet (pending)',
    widths: WIDTHS,
    rest: base({ 'GET /network': network({ bind: 'local_network', listening: 'loopback', pending: true }) }),
    rpc: RPC,
    render: showAt('pair-network', waitingSeed(287))
  },
  {
    id: 'pair-network-wsl',
    title: 'Pairing · another computer: on inside WSL (no address another computer can reach)',
    widths: WIDTHS,
    rest: base({ 'GET /network': network({ bind: 'local_network', listening: 'local_network', addresses: [], reason: 'wsl' }) }),
    rpc: RPC,
    render: showAt('pair-network', waitingSeed(287))
  },
  {
    id: 'pair-network-missing',
    title: 'Pairing · another computer: this Hermes does not know GET /network yet (updated with Hermes open)',
    widths: WIDTHS,
    rest: base({
      'GET /network': () => {
        throw { code: 'not_found', message: 'unknown route' }
      }
    }),
    rpc: RPC,
    render: showAt('pair-network', waitingSeed(287))
  },
  // the window connected to the Hermes of another computer: the code, the addresses and the download, that Hermes's own
  {
    id: 'pair-remote',
    title: 'Pairing · window connected to the Hermes of another computer: the code, the addresses, "Download the extension"',
    widths: WIDTHS,
    rest: base({
      'GET /network': network({ bind: 'local_network', listening: 'local_network', addresses: [{ address: '192.168.0.24' }] }),
      'GET /status': status({ desktop_build: { version: '0.2.2', build: '' } })
    }),
    rpc: RPC,
    render: showRemote('pair-remote', waitingSeed(287))
  },
  {
    id: 'pair-remote-update',
    title: 'Pairing · window connected to another computer, a browser on an older extension: "Download the new version"',
    widths: WIDTHS,
    rest: base({
      'GET /network': network({ bind: 'local_network', listening: 'local_network', addresses: [{ address: '192.168.0.24' }] }),
      'GET /status': status({ desktop_build: { version: '0.2.2', build: '' } }),
      'GET /devices': { items: [{ ...device('dev_9', 'Chrome — macOS', 6 * 86400, 120), ext_version: '0.2.1' }] }
    }),
    rpc: RPC,
    render: showRemote('pair-remote-update', waitingSeed(287))
  },
  {
    id: 'onboarding-devices-network-on',
    title: 'Welcome · Connected browsers with "Another computer" on: the state and Turn off',
    widths: WIDTHS,
    rest: base({
      'GET /extension/setup': SHIPPED,
      'GET /demo': { loaded: true },
      'GET /network': network({ bind: 'local_network', listening: 'local_network' }),
      'GET /devices': { items: [CHROME, device('dev_0', 'Brave — Linux', 40 * 86400, 3 * 86400)] }
    }),
    rpc: RPC,
    render: showAt('devices-network')
  },
  {
    id: 'onboarding-setup-offer',
    title: 'Pairing · "Set up the extension" offered next to the code',
    widths: WIDTHS,
    rest: base({ 'GET /extension/setup': setupStatus(), 'POST /extension/setup': SETUP_RESULT }),
    rpc: RPC,
    render: show(setupSeed())
  },
  {
    id: 'onboarding-setup-guide',
    title: 'Pairing · after the first click: the steps with where to click (Developer mode); nothing opened yet',
    widths: WIDTHS,
    rest: base({ 'GET /extension/setup': setupStatus(), 'POST /extension/setup': SETUP_RESULT }),
    rpc: RPC,
    render: show(setupSeed({ setupShown: true }))
  },
  {
    id: 'onboarding-setup-guide-drag',
    title: 'Pairing · after the first click, the person moved to the drag step (where to drop the folder)',
    widths: WIDTHS,
    rest: base({ 'GET /extension/setup': setupStatus(), 'POST /extension/setup': SETUP_RESULT }),
    rpc: RPC,
    render: show(setupSeed({ setupShown: true, setupGesture: 'drag' }))
  },
  {
    id: 'onboarding-setup-update-guide',
    title: 'Pairing · "Update the extension" clicked once: where Reload is, then "Update and open Google Chrome"',
    widths: WIDTHS,
    rest: base({
      'GET /extension/setup': setupStatus({ state: 'update_available', installed_version: '0.1.0', bundled_version: '0.2.0' }),
      'POST /extension/setup': UPDATED_RESULT,
      'GET /devices': { items: [{ ...CHROME, ext_version: '0.1.0' }] }
    }),
    rpc: RPC,
    render: show(setupSeed({ setupShown: true }))
  },
  {
    id: 'onboarding-setup-ready',
    title: 'Pairing · extension folder ready (with an older browser listed)',
    widths: WIDTHS,
    rest: base({
      'GET /extension/setup': setupStatus({ state: 'installed', installed_version: '0.1.0' }),
      'POST /extension/setup': { ...SETUP_RESULT, action: 'unchanged' },
      'GET /devices': { items: [device('dev_0', 'Brave — Linux', 40 * 86400, 3 * 86400)] }
    }),
    rpc: RPC,
    render: show(setupSeed())
  },
  {
    id: 'onboarding-setup-done',
    title: 'Pairing · after "Set up the extension" (the browser gestures left; where the Developer mode switch is)',
    widths: WIDTHS,
    rest: base({ 'GET /extension/setup': setupStatus({ state: 'installed', installed_version: '0.1.0' }), 'POST /extension/setup': SETUP_RESULT }),
    rpc: RPC,
    render: show(setupSeed({ setup: SETUP_RESULT }))
  },
  {
    id: 'onboarding-setup-done-drag',
    title: 'Pairing · after "Set up the extension", second gesture: drag the folder (where to drop it)',
    widths: WIDTHS,
    rest: base({ 'GET /extension/setup': setupStatus({ state: 'installed', installed_version: '0.1.0' }), 'POST /extension/setup': SETUP_RESULT }),
    rpc: RPC,
    render: show(setupSeed({ setup: SETUP_RESULT, setupGesture: 'drag' }))
  },
  {
    id: 'onboarding-setup-done-opera',
    title: 'Pairing · after "Set up the extension" in Opera (its own button names in the drawing)',
    widths: WIDTHS,
    rest: base({
      'GET /extension/setup': setupStatus({ state: 'installed', installed_version: '0.1.0', browsers: [OPERA_BROWSER] }),
      'POST /extension/setup': OPERA_RESULT
    }),
    rpc: RPC,
    render: show(setupSeed({ setup: OPERA_RESULT }))
  },
  {
    id: 'onboarding-setup-done-code',
    title: 'Pairing · the extension asked for the code (it moved to the code step by itself; the code stands out)',
    widths: WIDTHS,
    rest: base({ 'GET /extension/setup': setupStatus({ state: 'installed', installed_version: '0.1.0' }), 'POST /extension/setup': SETUP_RESULT }),
    rpc: RPC,
    render: show(setupSeed({ setup: SETUP_RESULT, setupGesture: 'code' }))
  },
  {
    id: 'onboarding-setup-updated-waiting',
    title: 'Pairing · after "Update the files": Reload not seen yet (the browser still reports the older version; where Reload is)',
    widths: WIDTHS,
    rest: base({
      'GET /extension/setup': SHIPPED,
      'POST /extension/setup': UPDATED_RESULT,
      'GET /devices': { items: [{ ...CHROME, ext_version: '0.1.9' }] }
    }),
    rpc: RPC,
    render: show(setupSeed({ setup: UPDATED_RESULT }))
  },
  {
    id: 'onboarding-setup-updated-reloaded',
    title: 'Pairing · after "Update the files": the browser reports the new version ("Extension updated", waits for OK)',
    widths: WIDTHS,
    rest: base({
      'GET /extension/setup': SHIPPED,
      'POST /extension/setup': UPDATED_RESULT,
      'GET /devices': reloadedAfter(RELOAD_AFTER_MS)
    }),
    rpc: RPC,
    render: show(setupSeed({ setup: UPDATED_RESULT }))
  },
  {
    id: 'onboarding-setup-manual',
    title: 'Pairing · no bundled extension (install by hand)',
    widths: WIDTHS,
    rest: base({ 'GET /extension/setup': setupStatus({ state: 'unavailable', bundled_version: null }) }),
    rpc: RPC,
    render: show(setupSeed())
  },
  {
    id: 'onboarding-setup-read-failed',
    title: 'Pairing · the folder check failed (the button works anyway)',
    widths: WIDTHS,
    rest: base({
      'GET /extension/setup': () => {
        throw { code: 'internal', message: 'database is locked' }
      },
      'POST /extension/setup': SETUP_RESULT
    }),
    rpc: RPC,
    render: show(setupSeed())
  },
  {
    id: 'onboarding-link-success',
    title: 'Paste link · added (looking up, slow, following, undone)',
    widths: WIDTHS,
    rest: base({ 'POST /channels/add': VERITASIUM }),
    rpc: RPC,
    render: show({ view: 'link', link: { items: linkAdded } })
  },
  {
    id: 'onboarding-link-error',
    title: 'Paste link · errors (format, duplicate, not found, YouTube down)',
    widths: WIDTHS,
    rest: base({
      'POST /channels/add': () => {
        throw { code: 'youtube_error', message: 'YouTube unavailable (HTTP 503)', details: { status: 503 } }
      }
    }),
    rpc: RPC,
    render: show({ view: 'link', link: { items: linkErrors, draft: 'some channel', fieldError: 'format' } })
  },
  {
    id: 'onboarding-demo-loading',
    title: 'Demo · loading (videos arriving)',
    widths: WIDTHS,
    rest: base({ 'GET /demo': { loaded: true }, 'GET /status': status({ refresh_running: true, new_total: 12 }) }),
    rpc: RPC,
    render: show({ view: 'demo', demo: { phase: 'arriving', report: REPORT, since: Date.now() - 4000, videos: 12 } })
  },
  {
    id: 'onboarding-demo-ready',
    title: 'Demo · ready (clear in view, closes by itself)',
    widths: WIDTHS,
    rest: base({ 'GET /demo': { loaded: true }, 'GET /status': status({ new_total: 37, last_rss_at: nowS() }) }),
    rpc: RPC,
    render: show({ view: 'demo', demo: { phase: 'ready', report: REPORT, since: Date.now() - 9000, videos: 37 } })
  },
  {
    id: 'onboarding-demo-degraded',
    title: 'Demo · flaky YouTube (strip)',
    widths: WIDTHS,
    rest: base({ 'GET /demo': { loaded: true }, 'GET /status': status({ refresh_running: true, rss_down_since: nowS() - 900 }) }),
    rpc: RPC,
    render: show({ view: 'demo', demo: { phase: 'arriving', report: REPORT, since: Date.now() - 4000 } })
  },
  {
    id: 'onboarding-demo-loaded',
    title: 'Demo · already loaded (clear demo)',
    widths: WIDTHS,
    rest: base({ 'GET /demo': { loaded: true } }),
    rpc: RPC,
    render: show({ view: 'demo', demo: { phase: 'loaded' } })
  },
  {
    id: 'onboarding-demo-error',
    title: 'Demo · failed to load (try again)',
    widths: WIDTHS,
    rest: base({
      'POST /demo/load': () => {
        throw { code: 'conflict', message: 'demo busy' }
      }
    }),
    rpc: RPC,
    render: show({ view: 'demo', demo: { phase: 'error', failed: 'load' } })
  }
]
