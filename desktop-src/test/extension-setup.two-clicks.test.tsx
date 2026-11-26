// "Set up the extension" and "Update the extension" in the pairing dialog: show first, then take the person to the
// browser. The first click only shows the steps with their drawings (Developer mode, then the drop area, with "Done,
// next step" / "Previous step"; or the Reload button after an update) — nothing written, nothing opened. The second
// click does it: "Open {browser} and the folder" writes the folder and opens the Extensions page and the folder;
// "Update and open {browser}" rewrites the files and opens only the Extensions page. The step in progress keeps its
// drawing after it, and "Open the Extensions page" opens only the page again. After an update, once the browser
// reports the new version, the dialog says "Extension updated" and waits for OK.
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Device, ExtensionBrowser, ExtensionSetupResult, ExtensionSetupStatus, StatusResponse } from '../../shared/api-types'
import { PLUGIN_ID, RPC_CAPABILITY, rpcMethod } from '../../shared/ids'
import { OnboardingDialog } from '../dialogs/onboarding'
import { LIVE_POLL_MS } from '../dialogs/onboarding/model'
import { ExtensionSetup } from '../dialogs/onboarding/setup'
import { setPluginContext } from '../lib/ctx'
import { registerLocales } from './locales'
import { $windowVisible } from '../lib/status'
import enJson from '../locales/en/onboarding.json'
import ptJson from '../locales/pt-BR/onboarding.json'
import { textOf } from './fake-rest'
import { advance, click, flush, render } from './render'
import { createMockCtx, rpcError, sdkMock } from './sdk-mock'

const L = (key: string, vars?: Record<string, string | number>) => textOf(enJson, key, vars)
const P = (key: string, vars?: Record<string, string | number>) => textOf(ptJson, key, vars)

const NOW_S = 1_762_700_000
const PATH = '/home-folder/ana/HermesTube Extension'
const CHROME: ExtensionBrowser = { key: 'chrome', name: 'Google Chrome', extensions_url: 'chrome://extensions/', sandbox: null, app_id: null, folder_visible: true }
const BRAVE: ExtensionBrowser = { key: 'brave', name: 'Brave', extensions_url: 'brave://extensions/', sandbox: null, app_id: null, folder_visible: true }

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
    devices_online: 0,
    ext_port: 47615,
    rss_down_since: null,
    rss_fallback_channels: 0
  }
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
const $$ = (root: ParentNode, sel: string) => [...root.querySelectorAll<HTMLElement>(sel)]
const bodies = () => sdkMock.restCalls.filter((c) => String(c.opts?.method ?? 'GET') === 'POST' && c.path.startsWith('/extension/setup')).map((c) => c.opts?.body)
const phase = (root: ParentNode) => $(root, '[data-part="ext-setup"]')?.getAttribute('data-phase') ?? null
const first = (root: ParentNode) => $(root, '[data-part="ext-setup-action"]')
const second = (root: ParentNode) => $(root, '[data-part="ext-setup-go"]')
const art = (root: ParentNode, step: string) => $(root, `[data-part="steps"] li[data-step="${step}"] svg[data-part="ext-art"]`)
const arts = (root: ParentNode) => $$(root, 'svg[data-part="ext-art"]')
const next = (root: ParentNode) => $(root, '[data-part="ext-setup-step-next"]')
const back = (root: ParentNode) => $(root, '[data-part="ext-setup-step-back"]')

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

describe('first time: show the steps, then open the browser and the folder', () => {
  it('first click: the steps with the Developer mode drawing; nothing written, nothing opened', async () => {
    backend({ 'GET /extension/setup': statusOf(), 'POST /extension/setup': resultOf() })
    const view = render(<ExtensionSetup connected={false} />)
    await flush(10)
    expect(arts(view.container)).toHaveLength(0)
    click(first(view.container))
    await flush(5)
    expect(phase(view.container)).toBe('guide')
    expect(bodies()).toEqual([])
    expect(art(view.container, 'dev')?.getAttribute('data-art')).toBe('dev')
    expect(arts(view.container)).toHaveLength(1)
    expect(second(view.container)?.textContent).toContain(L('pair.setup.open_action', { browser: 'Google Chrome' }))
    expect($(view.container, '[data-part="steps"] li[data-step="folder"]')?.textContent).toContain(L('pair.setup.step_open', { browser: 'Google Chrome' }))
    // "Done, next step" / "Previous step" work before the browser is open
    click(next(view.container))
    expect(art(view.container, 'drag')?.getAttribute('data-art')).toBe('load')
    click(back(view.container))
    expect(art(view.container, 'dev')?.getAttribute('data-art')).toBe('dev')
    await advance(10 * 60_000)
    expect(bodies()).toEqual([])
  })

  it('second click: one POST that writes the folder and opens the page and the folder; the step in progress keeps its drawing', async () => {
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    backend({ 'GET /extension/setup': statusOf(), 'POST /extension/setup': () => gate.then(() => resultOf()) })
    const view = render(<ExtensionSetup connected={false} />)
    await flush(10)
    click(first(view.container))
    await flush(5)
    click(next(view.container)) // the person already looked at the drag step
    click(second(view.container))
    click(second(view.container)) // a second click while busy sends nothing
    await flush(5)
    expect(bodies()).toEqual([{ browser: 'chrome' }])
    // while it runs the drawing is still there
    expect(art(view.container, 'drag')?.getAttribute('data-art')).toBe('load')
    release()
    await flush(10)
    expect(phase(view.container)).toBe('done')
    expect(art(view.container, 'drag')?.getAttribute('data-art')).toBe('load')
    expect($(view.container, '[data-part="steps"] li[data-step="folder"]')?.textContent).toContain(L('pair.setup.step_folder'))
    expect(view.text()).toContain(L('pair.setup.opened', { browser: 'Google Chrome' }))
  })

  it('after the second click, "Open the Extensions page" opens only the page; the steps stay', async () => {
    let n = 0
    backend({
      'GET /extension/setup': statusOf(),
      'POST /extension/setup': () => (++n === 1 ? resultOf() : resultOf({ action: 'unchanged', opened: { extensions_page: true, folder: false } }))
    })
    const view = render(<ExtensionSetup connected={false} />)
    await flush(10)
    click(first(view.container))
    await flush(5)
    click(second(view.container))
    await flush(10)
    const reopen = $(view.container, '[data-part="ext-setup-open-page"]')
    expect(reopen?.textContent).toContain(L('pair.setup.reopen'))
    click(reopen)
    await flush(10)
    expect(bodies()).toEqual([{ browser: 'chrome' }, { browser: 'chrome', open_folder: false }])
    expect(phase(view.container)).toBe('done')
    expect($(view.container, '[data-part="steps"] li[data-step="folder"]')?.textContent).toContain(L('pair.setup.step_folder'))
    expect(art(view.container, 'dev')?.getAttribute('data-art')).toBe('dev')
  })

  it('the browser chosen before the second click is the one the POST names and the button says', async () => {
    backend({ 'GET /extension/setup': statusOf({ browsers: [CHROME, BRAVE] }), 'POST /extension/setup': resultOf({ browser: BRAVE }) })
    const view = render(<ExtensionSetup connected={false} />)
    await flush(10)
    click(first(view.container))
    await flush(5)
    click($(view.container, '[data-part="ext-setup-browser"][data-key="brave"]'))
    expect(second(view.container)?.textContent).toContain(L('pair.setup.open_action', { browser: 'Brave' }))
    click(second(view.container))
    await flush(10)
    expect(bodies()).toEqual([{ browser: 'brave' }])
  })

  it('PT-BR', async () => {
    sdkMock.locale.set('pt-BR')
    backend({ 'GET /extension/setup': statusOf(), 'POST /extension/setup': resultOf() })
    const view = render(<ExtensionSetup connected={false} />)
    await flush(10)
    click(first(view.container))
    await flush(5)
    expect(second(view.container)?.textContent).toContain(P('pair.setup.open_action', { browser: 'Google Chrome' }))
  })
})

describe('update from the setup part: the same two clicks and the same end', () => {
  const OLD: Device = { id: 'd1', name: 'Chrome — macOS', created_at: NOW_S - 9_000, last_seen: NOW_S - 5, revoked_at: null, origin: null, ext_version: '0.1.0' }

  it.each([
    ['a newer version', statusOf({ state: 'update_available', installed_version: '0.1.0' }), 'pair.setup.update_action'],
    ['the same version with other files', statusOf({ state: 'update_available', installed_version: '0.2.0' }), 'pair.setup.repair_action']
  ])('%s: first click shows the Reload drawing; second click updates and opens only the page; then "Extension updated" + OK', async (_l, status, firstLabel) => {
    let items: Device[] = [OLD]
    const done = vi.fn()
    backend({ 'GET /extension/setup': status, 'POST /extension/setup': resultOf({ action: 'updated', opened: { extensions_page: true, folder: false } }), 'GET /devices': () => ({ items }) })
    const view = render(<ExtensionSetup connected={false} onDone={done} />)
    await flush(10)
    expect(first(view.container)?.textContent).toContain(L(firstLabel))
    click(first(view.container))
    await flush(5)
    expect(phase(view.container)).toBe('update_guide')
    expect(bodies()).toEqual([])
    expect(art(view.container, 'reload')?.getAttribute('data-art')).toBe('reload')
    expect(second(view.container)?.textContent).toContain(L('pair.setup.update_open', { browser: 'Google Chrome' }))
    await advance(60_000)
    expect(bodies()).toEqual([])

    click(second(view.container))
    await flush(10)
    expect(bodies()).toEqual([{ browser: 'chrome', open_folder: false }])
    expect(phase(view.container)).toBe('done')
    expect(art(view.container, 'reload')?.getAttribute('data-art')).toBe('reload')

    items = [{ ...OLD, ext_version: '0.2.0' }]
    await act(async () => {
      await advance(LIVE_POLL_MS)
    })
    await flush(5)
    const end = $(view.container, '[data-part="ext-setup-updated"]')
    expect(end?.textContent).toContain(L('pair.setup.updated_title'))
    await advance(5 * 60_000)
    expect(done).not.toHaveBeenCalled() // stays until OK
    const ok = $(view.container, '[data-part="ext-setup-ok"]')
    expect(ok?.textContent).toBe(L('pair.setup.ok'))
    click(ok)
    expect(done).toHaveBeenCalledTimes(1)
  })

  it('in the welcome dialog, OK closes it', async () => {
    let items: Device[] = [OLD]
    const onClose = vi.fn()
    backend({
      'GET /extension/setup': statusOf({ state: 'update_available', installed_version: '0.1.0' }),
      'POST /extension/setup': resultOf({ action: 'updated', opened: { extensions_page: true, folder: false } }),
      'GET /devices': () => ({ items }),
      'GET /channels': { items: [], total: 0 },
      'GET /status': serverStatus(),
      'GET /demo': { loaded: false }
    })
    sdkMock.requestHandler = (method) => {
      if (method === 'runtime.describe') return { capabilities: [RPC_CAPABILITY] }
      if (method === rpcMethod('pair.start')) return { ok: true, data: { code: '482913', expires_at: Math.floor(Date.now() / 1000) + 300, port: 47615 } }
      throw rpcError(-32601, method)
    }
    const view = render(<OnboardingDialog step="pair" onClose={onClose} />)
    await flush(10)
    click(first(view.container))
    await flush(5)
    click(second(view.container))
    await flush(10)
    items = [{ ...OLD, ext_version: '0.2.0' }]
    await act(async () => {
      await advance(LIVE_POLL_MS)
    })
    await flush(5)
    click($(view.container, '[data-part="ext-setup-ok"]'))
    await flush(2)
    expect(onClose).toHaveBeenCalled()
  })
})
