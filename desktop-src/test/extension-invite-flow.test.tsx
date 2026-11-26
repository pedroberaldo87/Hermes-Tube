// One path to connect the extension: the folder Hermes writes carries a single-use invitation, so the extension
// connects by itself and the screen only waits for it.
//   - the code waits folded behind "Connect another way";
//   - the screen turns to "connected" as soon as the device shows up;
//   - the old-extension strip says "open the extension and click Update" first;
//   - the welcome card does not promise that nothing leaves the machine.
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Device, ExtensionSetupStatus, StatusResponse } from '../../shared/api-types'
import { PLUGIN_ID } from '../../shared/ids'
import { PairPanel } from '../dialogs/onboarding/pair'
import { setPluginContext } from '../lib/ctx'
import { $extUpdateDialog } from '../lib/ext-update'
import { $windowVisible } from '../lib/status'
import enHome from '../locales/en/home.json'
import enOnboarding from '../locales/en/onboarding.json'
import ptHome from '../locales/pt-BR/home.json'
import ptOnboarding from '../locales/pt-BR/onboarding.json'
import { LIVE_POLL_MS } from '../dialogs/onboarding/model'
import { registerLocales } from './locales'
import { click, flush, render } from './render'
import { createMockCtx, host, sdkMock } from './sdk-mock'

type Tree = { [k: string]: Tree | string }
function from(tree: unknown, key: string, vars: Record<string, string | number> = {}): string {
  let node: unknown = tree
  for (const part of key.split('.')) node = node && typeof node === 'object' ? (node as Tree)[part] : undefined
  if (typeof node !== 'string') throw new Error(`missing key: ${key}`)
  return node.replace(/\{(\w+)\}/g, (m, n: string) => (n in vars ? String(vars[n]) : m))
}
const O = (key: string, vars?: Record<string, string | number>) => from(enOnboarding, key, vars)

const NOW_S = 1_762_700_000

function setupStatus(extra: Partial<ExtensionSetupStatus> = {}): ExtensionSetupStatus {
  return { state: 'not_installed', path: '/home-folder/office/HermesTube Extension', bundled_version: '0.2.0', installed_version: null, platform: 'macos', browsers: [], ...extra }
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
    rss_fallback_channels: 0
  }
}

type Route = unknown | ((body: unknown, path: string) => unknown)

function backend(routes: Record<string, Route>) {
  sdkMock.restHandler = (path, opts) => {
    const method = String(opts?.method ?? 'GET').toUpperCase()
    const key = `${method} ${path.split('?')[0]}`
    if (!(key in routes)) return { ok: false, error: { code: 'not_found', message: `no route ${key}` } }
    const route = routes[key]
    return Promise.resolve()
      .then(() => (typeof route === 'function' ? (route as (b: unknown, p: string) => unknown)(opts?.body, path) : route))
      .then(
        (data) => ({ ok: true, data }),
        (error: unknown) => ({ ok: false, error })
      )
  }
}

const calls = (method: string, path: string) => sdkMock.restCalls.filter((c) => String(c.opts?.method ?? 'GET') === method && c.path.split('?')[0] === path)
const $ = (root: ParentNode, sel: string) => root.querySelector(sel)
const hostAny = host as unknown as Record<string, unknown>

function connections(active: 'local' | 'remote') {
  hostAny.connections = () =>
    Promise.resolve([
      { id: 'local', kind: 'local', label: 'This device', primary: true, tokenSet: false, tokenPreview: null },
      { id: 'office', kind: 'remote', label: 'Office', url: 'https://office.example.net:9119', primary: false, tokenSet: true, tokenPreview: null }
    ])
  hostAny.activeConnectionId = () => (active === 'local' ? null : 'office')
  act(() => host.state.connectionId.set(active === 'local' ? null : 'office'))
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW_S * 1000)
  const h = createMockCtx(PLUGIN_ID)
  setPluginContext(h.ctx)
  registerLocales(h.ctx)
  $windowVisible.set(true)
})

afterEach(() => {
  delete hostAny.activeConnectionId
  delete hostAny.connections
  host.state.connectionId.set(null)
  $extUpdateDialog.set(null)
  vi.restoreAllMocks()
})

describe('the pairing panel: one path', () => {
  function pairBackend(devices: () => Device[]) {
    backend({
      'GET /extension/setup': setupStatus(),
      'GET /devices': () => ({ items: devices() }),
      'GET /channels': { items: [], total: 0 },
      'GET /status': serverStatus(),
      'POST /pair/start': { code: '482913', expires_at: NOW_S + 300, port: 47615 }
    })
    sdkMock.requestHandler = (method) => {
      if (method === 'runtime.describe') return { capabilities: [] }
      throw Object.assign(new Error('nope'), { code: -32601 })
    }
  }

  it('waits for the extension; the code waits folded behind "Connect another way"', async () => {
    connections('local')
    pairBackend(() => [])
    const view = render(<PairPanel onFinish={() => undefined} onDirty={() => undefined} />)
    await flush(15)
    expect($(view.container, '[data-part="pair-live"]')?.textContent).toContain(O('pair.waiting'))
    const fold = $(view.container, '[data-part="pair-other-way"]') as HTMLDetailsElement | null
    expect(fold).not.toBeNull()
    expect(fold!.open).toBe(false)
    expect($(fold!, 'summary')?.textContent).toContain(O('pair.other_way'))
    // the code lives only inside the fold
    const code = $(view.container, '[data-part="pair-code"]')
    expect(code && fold!.contains(code)).toBe(true)
    expect(O('pair.step_open')).not.toMatch(/code/i)
  })

  it('the device shows up (the invitation worked): connected, at once', async () => {
    connections('local')
    let items: Device[] = []
    pairBackend(() => items)
    const view = render(<PairPanel onFinish={() => undefined} onDirty={() => undefined} />)
    await flush(15)
    expect($(view.container, '[data-part="pair-success"]')).toBeNull()
    items = [{ id: 'dev_new', name: 'Chrome — macOS', created_at: NOW_S + 5, last_seen: NOW_S + 5, revoked_at: null, origin: null } as Device]
    vi.setSystemTime((NOW_S + 6) * 1000)
    await act(async () => {
      vi.advanceTimersByTime(LIVE_POLL_MS + 10)
    })
    await flush(15)
    expect($(view.container, '[data-part="pair"]')?.getAttribute('data-phase')).toBe('syncing')
    expect($(view.container, '[data-part="pair-success"]')?.textContent).toContain(O('pair.connected_title', { name: 'Chrome — macOS' }))
  })
})

describe('texts', () => {
  it('the welcome card no longer promises that nothing leaves the machine', () => {
    const en = from(enHome, 'welcome.pair_desc')
    const pt = from(ptHome, 'welcome.pair_desc')
    expect(en).not.toMatch(/nothing leaves/i)
    expect(pt).not.toMatch(/nada sai/i)
    expect(en).toMatch(/Hermes/)
    expect(pt).toMatch(/Hermes/)
  })

  it('the old-extension strip says: open the extension and click Update', async () => {
    connections('local')
    const outdated = { id: 'd1', name: 'Chrome — macOS', created_at: NOW_S - 999, last_seen: NOW_S - 60, revoked_at: null, origin: null, ext_version: '0.1.0' } as Device
    backend({
      'GET /devices': { items: [outdated] },
      'GET /extension/setup': setupStatus({ state: 'update_available', installed_version: '0.1.0' }),
      'GET /status': serverStatus()
    })
    const { ExtUpdateStrip } = await import('../components/ext-update')
    const view = render(<ExtUpdateStrip />)
    await flush(20)
    const strip = $(view.container, '[data-part="ext-update"]')
    expect(strip?.textContent).toContain(O('update_banner.self'))
    expect(O('update_banner.self')).toMatch(/Update/)
    expect(from(ptOnboarding, 'update_banner.self')).toMatch(/Atualizar/)
    // the dialog (rewrite the folder and Reload) is the other way
    expect(view.text()).toContain(O('update_banner.other_way'))
  })
})
