// The welcome dialog follows the extension to the code step. After the second click ("Open {browser} and the folder"),
// the dialog reads GET /status every 2 s while the window is visible; once `ext_pairing_seen_at` (the extension's
// pairing screen said it was open) passes what was known at the click, the dialog moves by itself to "Type the code in
// the browser extension": the drawing of the step before goes away and the code is highlighted. Without that signal
// nothing changes ("Done, next step" / "Previous step" keep working).
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ExtensionBrowser, ExtensionSetupResult, ExtensionSetupStatus, StatusResponse } from '../../shared/api-types'
import { PLUGIN_ID, RPC_CAPABILITY, rpcMethod } from '../../shared/ids'
import { OnboardingDialog } from '../dialogs/onboarding'
import { LIVE_POLL_MS } from '../dialogs/onboarding/model'
import { ExtensionSetup, helloAfter } from '../dialogs/onboarding/setup'
import { setPluginContext } from '../lib/ctx'
import { registerLocales } from './locales'
import { $windowVisible } from '../lib/status'
import enJson from '../locales/en/onboarding.json'
import ptJson from '../locales/pt-BR/onboarding.json'
import { textOf } from './fake-rest'
import { advance, click, flush, render, until } from './render'
import { createMockCtx, rpcError, sdkMock } from './sdk-mock'

const L = (key: string, vars?: Record<string, string | number>) => textOf(enJson, key, vars)
const P = (key: string, vars?: Record<string, string | number>) => textOf(ptJson, key, vars)

const NOW_S = 1_762_700_000
const PATH = '/home-folder/ana/HermesTube Extension'
const CHROME: ExtensionBrowser = { key: 'chrome', name: 'Google Chrome', extensions_url: 'chrome://extensions/', sandbox: null, app_id: null, folder_visible: true }

function statusOf(extra: Partial<ExtensionSetupStatus> = {}): ExtensionSetupStatus {
  return { state: 'not_installed', path: PATH, bundled_version: '0.2.0', installed_version: null, platform: 'macos', browsers: [CHROME], ...extra }
}

function resultOf(extra: Partial<ExtensionSetupResult> = {}): ExtensionSetupResult {
  return {
    state: 'installed',
    action: 'installed',
    path: PATH,
    version: '0.2.0',
    opened: { extensions_page: true, folder: true },
    open_problem: null,
    platform: 'macos',
    browser: CHROME,
    ...extra
  }
}

/** `seen`: `undefined` = an older backend without the field. */
function serverStatus(seen?: number | null): StatusResponse {
  const base: StatusResponse = {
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
    rss_fallback_channels: 0
  }
  return seen === undefined ? base : { ...base, ext_pairing_seen_at: seen }
}

type Route = unknown | ((body: unknown) => unknown)

function backend(routes: Record<string, Route>) {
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

const $ = (root: ParentNode, sel: string) => root.querySelector<HTMLElement>(sel)
const statusReads = () => sdkMock.restCalls.filter((c) => String(c.opts?.method ?? 'GET') === 'GET' && c.path.split('?')[0] === '/status').length
const first = (root: ParentNode) => $(root, '[data-part="ext-setup-action"]')
const second = (root: ParentNode) => $(root, '[data-part="ext-setup-go"]')
const art = (root: ParentNode, step: string) => $(root, `[data-part="steps"] li[data-step="${step}"] svg[data-part="ext-art"]`)
const stepStatus = (root: ParentNode, step: string) => $(root, `[data-part="steps"] li[data-step="${step}"]`)?.getAttribute('data-status') ?? null
const current = (root: ParentNode) => $(root, '[data-part="ext-setup-step-current"]')?.closest('li')?.getAttribute('data-step') ?? null
const next = (root: ParentNode) => $(root, '[data-part="ext-setup-step-next"]')
const back = (root: ParentNode) => $(root, '[data-part="ext-setup-step-back"]')

async function tick(ms = LIVE_POLL_MS) {
  await act(async () => {
    await advance(ms)
  })
  await flush(5)
}

/** Mounts the setup part and does both clicks (the person stays on the drag step before the second one). */
async function toBrowser(seen: () => number | null | undefined, opts: { gesture?: 'dev' | 'drag' } = {}) {
  backend({ 'GET /extension/setup': statusOf(), 'POST /extension/setup': resultOf(), 'GET /status': () => serverStatus(seen()) })
  const view = render(<ExtensionSetup connected={false} />)
  await until(() => first(view.container))
  click(first(view.container))
  await flush(5)
  if (opts.gesture !== 'dev') click(next(view.container))
  click(second(view.container))
  await until(() => $(view.container, '[data-part="ext-setup-open-page"]'))
  return view
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW_S * 1000)
  const h = createMockCtx(PLUGIN_ID)
  setPluginContext(h.ctx)
  registerLocales(h.ctx)
  $windowVisible.set(true)
  sdkMock.locale.set('en')
})

afterEach(() => {
  sdkMock.locale.set('en')
  vi.restoreAllMocks()
})

describe('the rule', () => {
  it('a hello after what was known at the click; without that baseline, not older than the click', () => {
    expect(helloAfter(undefined, null, NOW_S * 1000)).toBe(false)
    expect(helloAfter(null, null, NOW_S * 1000)).toBe(false)
    expect(helloAfter(NOW_S + 1, NOW_S, NOW_S * 1000)).toBe(true)
    expect(helloAfter(NOW_S, NOW_S, NOW_S * 1000)).toBe(false)
    // known "never" at the click: any hello is new (the server clock may differ from this one)
    expect(helloAfter(NOW_S - 600, null, NOW_S * 1000)).toBe(true)
    // baseline not known (status not read yet): compare with the click
    expect(helloAfter(NOW_S - 600, undefined, NOW_S * 1000)).toBe(false)
    expect(helloAfter(NOW_S + 2, undefined, NOW_S * 1000)).toBe(true)
  })
})

describe('after the second click', () => {
  it('the extension says hello → the code step by itself; the drawing goes away', async () => {
    let seen: number | null = null
    const view = await toBrowser(() => seen)
    expect(current(view.container)).toBe('drag')
    expect(art(view.container, 'drag')?.getAttribute('data-art')).toBe('load')
    await tick()
    expect(current(view.container)).toBe('drag') // nothing yet
    seen = NOW_S + 4
    await tick()
    expect(current(view.container)).toBe('code')
    expect(stepStatus(view.container, 'code')).toBe('running')
    expect(stepStatus(view.container, 'drag')).toBe('done')
    expect(stepStatus(view.container, 'dev')).toBe('done')
    expect(art(view.container, 'drag')).toBeNull()
    expect($(view.container, '[data-part="steps"] li[data-step="code"]')?.textContent).toContain(L('pair.setup.step_code'))
  })

  it('from the Developer mode step too (the person never pressed "Done, next step")', async () => {
    let seen: number | null = null
    const view = await toBrowser(() => seen, { gesture: 'dev' })
    expect(current(view.container)).toBe('dev')
    seen = NOW_S + 9
    await tick()
    expect(current(view.container)).toBe('code')
    expect(art(view.container, 'dev')).toBeNull()
  })

  it('reads GET /status every 2 s while it waits, and not with the window hidden', async () => {
    const view = await toBrowser(() => null)
    const n0 = statusReads()
    await tick()
    await tick()
    expect(statusReads()).toBeGreaterThanOrEqual(n0 + 2)
    $windowVisible.set(false)
    await flush(2)
    const n1 = statusReads()
    await tick(5 * LIVE_POLL_MS)
    expect(statusReads()).toBe(n1)
    expect(current(view.container)).toBe('drag')
  })

  it('a hello older than the click (the value already known then) does not move anything', async () => {
    let seen: number | null = NOW_S - 300
    backend({ 'GET /extension/setup': statusOf(), 'POST /extension/setup': resultOf(), 'GET /status': () => serverStatus(seen) })
    const view = render(<ExtensionSetup connected={false} />)
    await until(() => first(view.container))
    click(first(view.container))
    await flush(5)
    click(next(view.container))
    click(second(view.container))
    await flush(10)
    await tick()
    await tick()
    expect(current(view.container)).toBe('drag')
    seen = NOW_S + 3
    await tick()
    expect(current(view.container)).toBe('code')
  })

  it('an older backend (no field): nothing changes, the buttons still move between the steps', async () => {
    const view = await toBrowser(() => undefined)
    await tick()
    await tick()
    expect(current(view.container)).toBe('drag')
    click(next(view.container))
    expect(current(view.container)).toBe('code')
    click(back(view.container))
    expect(current(view.container)).toBe('drag')
  })

  it('after moving by itself, "Previous step" still works and the same hello does not pull it back', async () => {
    let seen: number | null = null
    const view = await toBrowser(() => seen)
    seen = NOW_S + 4
    await tick()
    expect(current(view.container)).toBe('code')
    click(back(view.container))
    expect(current(view.container)).toBe('drag')
    await tick()
    await tick()
    expect(current(view.container)).toBe('drag')
    // the extension's screen opened again: a new hello moves it again
    seen = NOW_S + 30
    await tick()
    expect(current(view.container)).toBe('code')
  })

  it('stops reading once on the code step', async () => {
    let seen: number | null = null
    const view = await toBrowser(() => seen)
    seen = NOW_S + 4
    await tick()
    expect(current(view.container)).toBe('code')
    const n = statusReads()
    await tick(5 * LIVE_POLL_MS)
    expect(statusReads()).toBe(n)
  })

  it('before the second click nothing is read for this', async () => {
    backend({ 'GET /extension/setup': statusOf(), 'GET /status': () => serverStatus(NOW_S + 50) })
    const view = render(<ExtensionSetup connected={false} />)
    await until(() => first(view.container))
    click(first(view.container))
    await flush(5)
    await tick(5 * LIVE_POLL_MS)
    expect(statusReads()).toBe(0)
    expect(current(view.container)).toBe('dev')
  })

  it('PT-BR: the code step says the extension connects by itself (no code to type)', async () => {
    sdkMock.locale.set('pt-BR')
    let seen: number | null = null
    const view = await toBrowser(() => seen)
    seen = NOW_S + 4
    await tick()
    expect($(view.container, '[data-part="steps"] li[data-step="code"]')?.textContent).toContain(P('pair.setup.step_code'))
    expect(P('pair.setup.step_code')).toBe('A extensão se conecta ao Hermes sozinha')
    expect(L('pair.setup.step_code')).toBe('The extension connects to Hermes by itself')
  })
})

describe('in the welcome dialog', () => {
  it('the code is highlighted once the code step is current', async () => {
    let seen: number | null = null
    backend({
      'GET /extension/setup': statusOf(),
      'POST /extension/setup': resultOf(),
      'GET /devices': { items: [] },
      'GET /channels': { items: [], total: 0 },
      'GET /status': () => serverStatus(seen),
      'GET /demo': { loaded: false }
    })
    sdkMock.requestHandler = (method) => {
      if (method === 'runtime.describe') return { capabilities: [RPC_CAPABILITY] }
      if (method === rpcMethod('pair.start')) return { ok: true, data: { code: '482913', expires_at: Math.floor(Date.now() / 1000) + 300, port: 47615 } }
      throw rpcError(-32601, method)
    }
    const view = render(<OnboardingDialog step="pair" onClose={() => undefined} />)
    await until(() => first(view.container))
    const code = () => $(view.container, '[data-part="pair-code"]')
    await until(() => code())
    expect(code()?.getAttribute('data-highlight')).toBe('false')
    click(first(view.container))
    await flush(5)
    click(second(view.container))
    await until(() => $(view.container, '[data-part="ext-setup-open-page"]'))
    expect(code()?.getAttribute('data-highlight')).toBe('false')
    seen = NOW_S + 4
    await tick()
    expect(current(view.container)).toBe('code')
    expect(code()?.getAttribute('data-highlight')).toBe('true')
    click(back(view.container))
    await flush(2)
    expect(code()?.getAttribute('data-highlight')).toBe('false')
  })
})
