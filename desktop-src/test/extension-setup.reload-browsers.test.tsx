// The Reload step after "Update the extension" in the setup part, with more than one browser paired. Only one of the
// browsers that still ran the older copy when the files were written can prove the Reload, by reporting the new
// version: a browser that already ran it proves nothing. When every one of them is disconnected meanwhile (from its
// popup, or elsewhere in Hermes), the step ends without claiming an update — the same rule as the update strip.
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Device, ExtensionBrowser, ExtensionSetupResult, ExtensionSetupStatus, StatusResponse } from '../../shared/api-types'
import { PLUGIN_ID, RPC_CAPABILITY, rpcMethod } from '../../shared/ids'
import { OnboardingDialog } from '../dialogs/onboarding'
import { LIVE_POLL_MS } from '../dialogs/onboarding/model'
import { ExtensionSetup } from '../dialogs/onboarding/setup'
import { setPluginContext } from '../lib/ctx'
import { reloadEnd } from '../lib/ext-update'
import { registerLocales } from './locales'
import { $windowVisible } from '../lib/status'
import enJson from '../locales/en/onboarding.json'
import { textOf } from './fake-rest'
import { advance, click, flush, render } from './render'
import { createMockCtx, rpcError, sdkMock } from './sdk-mock'

const L = (key: string, vars?: Record<string, string | number>) => textOf(enJson, key, vars)

const NOW_S = 1_762_700_000
const PATH = '/home-folder/ana/HermesTube Extension'
const CHROME: ExtensionBrowser = { key: 'chrome', name: 'Google Chrome', extensions_url: 'chrome://extensions/', sandbox: null, app_id: null, folder_visible: true }

const OLD: Device = { id: 'd-old', name: 'Chrome — macOS', created_at: NOW_S - 9_000, last_seen: NOW_S - 5, revoked_at: null, origin: null, ext_version: '0.1.0' }
const NEW: Device = { id: 'd-new', name: 'Brave — macOS', created_at: NOW_S - 8_000, last_seen: NOW_S - 5, revoked_at: null, origin: null, ext_version: '0.2.0' }

const RESULT: ExtensionSetupResult = {
  state: 'installed',
  action: 'updated',
  path: PATH,
  version: '0.2.0',
  opened: { extensions_page: true, folder: false },
  open_problem: null,
  platform: 'macos',
  browser: CHROME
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

let items: Device[]
let written: boolean

/** The backend: the folder holds the older copy until the POST rewrites it. */
function backend(extra: Record<string, unknown> = {}) {
  const routes: Record<string, () => unknown> = {
    'GET /extension/setup': (): ExtensionSetupStatus => ({
      state: written ? 'installed' : 'update_available',
      path: PATH,
      bundled_version: '0.2.0',
      installed_version: written ? '0.2.0' : '0.1.0',
      platform: 'macos',
      browsers: [CHROME]
    }),
    'POST /extension/setup': () => {
      written = true
      return RESULT
    },
    'GET /devices': () => ({ items: items.map((d) => ({ ...d })) }),
    ...Object.fromEntries(Object.entries(extra).map(([k, v]) => [k, () => v]))
  }
  sdkMock.restHandler = (path, opts) => {
    const key = `${String(opts?.method ?? 'GET').toUpperCase()} ${path.split('?')[0]}`
    const route = routes[key]
    if (!route) return { ok: false, error: { code: 'not_found', message: `no route ${key}` } }
    return Promise.resolve().then(() => ({ ok: true, data: route() }))
  }
}

const $ = (root: ParentNode, sel: string) => root.querySelector<HTMLElement>(sel)
const phase = (root: ParentNode) => $(root, '[data-part="ext-setup"]')?.getAttribute('data-phase') ?? null
const reloadStep = (root: ParentNode) => $(root, '[data-part="ext-setup"] [data-part="steps"] li[data-step="reload"]')
const updated = (root: ParentNode) => $(root, '[data-part="ext-setup-updated"]')

/** Settles until `find` returns something (bounded); never a fixed number of rounds. */
async function waitFor<T>(find: () => T | null | undefined, rounds = 200): Promise<T> {
  for (let i = 0; i < rounds; i++) {
    const hit = find()
    if (hit) return hit
    await flush(1)
  }
  throw new Error('waitFor: nothing showed up')
}

/** The two clicks of an update: the steps, then "Update and open {browser}"; resolves once the Reload step runs. */
async function updateAndOpen(root: ParentNode): Promise<void> {
  click(await waitFor(() => $(root, '[data-part="ext-setup-action"]')))
  click(await waitFor(() => $(root, '[data-part="ext-setup-go"]')))
  await waitFor(() => (reloadStep(root)?.getAttribute('data-status') === 'running' ? reloadStep(root) : null))
}

async function poll(times = 1): Promise<void> {
  for (let i = 0; i < times; i++) {
    await act(async () => {
      await advance(LIVE_POLL_MS)
    })
  }
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW_S * 1000)
  const h = createMockCtx(PLUGIN_ID)
  setPluginContext(h.ctx)
  registerLocales(h.ctx)
  $windowVisible.set(true)
  sdkMock.locale.set('en')
  items = [OLD, NEW]
  written = false
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('reloadEnd', () => {
  it('updated only by a waited-for browser on the version; gone once none of them is paired; otherwise waiting', () => {
    expect(reloadEnd(['d-old'], [OLD, NEW], '0.2.0')).toBeNull()
    expect(reloadEnd(['d-old'], [{ ...OLD, ext_version: '0.2.0' }, NEW], '0.2.0')).toBe('updated')
    expect(reloadEnd(['d-old'], [{ ...OLD, ext_version: '0.2.0', revoked_at: NOW_S }, NEW], '0.2.0')).toBe('gone')
    expect(reloadEnd(['d-old'], [NEW], '0.2.0')).toBe('gone')
  })
})

describe('Reload step with two browsers, one of them already on the new version', () => {
  it('the browser that already ran the new version proves nothing: the step keeps waiting', async () => {
    backend()
    const view = render(<ExtensionSetup connected={false} />)
    await updateAndOpen(view.container)
    await poll(3)
    expect(updated(view.container)).toBeNull()
    expect(reloadStep(view.container)?.getAttribute('data-status')).toBe('running')
  })

  it('the outdated browser is disconnected meanwhile: no "Extension updated"; the Reload step ends without claiming anything', async () => {
    backend()
    const done = vi.fn()
    const view = render(<ExtensionSetup connected={false} onDone={done} />)
    await updateAndOpen(view.container)
    items = [{ ...OLD, revoked_at: NOW_S + 1 }, NEW]
    await poll()
    await waitFor(() => (reloadStep(view.container) ? null : view.container))
    expect(updated(view.container)).toBeNull()
    expect($(view.container, '[data-part="ext-setup-ok"]')).toBeNull()
    expect(view.text()).not.toContain(L('pair.setup.updated_title'))
    // back to what the folder holds now (already written: nothing to click again for the update)
    expect(await waitFor(() => (phase(view.container) === 'ready' ? phase(view.container) : null))).toBe('ready')
    await poll(3)
    expect(updated(view.container)).toBeNull()
    expect(done).not.toHaveBeenCalled()
  })

  it('also when the disconnected browser drops off the list entirely', async () => {
    backend()
    const view = render(<ExtensionSetup connected={false} />)
    await updateAndOpen(view.container)
    items = [NEW]
    await poll()
    await waitFor(() => (reloadStep(view.container) ? null : view.container))
    expect(updated(view.container)).toBeNull()
  })

  it('the outdated browser really reloads: "Extension updated" and OK', async () => {
    backend()
    const done = vi.fn()
    const view = render(<ExtensionSetup connected={false} onDone={done} />)
    await updateAndOpen(view.container)
    await poll()
    expect(updated(view.container)).toBeNull()
    items = [{ ...OLD, ext_version: '0.2.0' }, NEW]
    await poll()
    const end = await waitFor(() => updated(view.container))
    expect(end.textContent).toContain(L('pair.setup.updated_title'))
    click(await waitFor(() => $(view.container, '[data-part="ext-setup-ok"]')))
    expect(done).toHaveBeenCalledTimes(1)
  })

  describe('in the welcome dialog (the pairing panel already reads the browser list)', () => {
    const welcome = (onClose: () => void) => {
      backend({ 'GET /channels': { items: [], total: 0 }, 'GET /status': serverStatus(), 'GET /demo': { loaded: false } })
      sdkMock.requestHandler = (method) => {
        if (method === 'runtime.describe') return { capabilities: [RPC_CAPABILITY] }
        if (method === rpcMethod('pair.start')) return { ok: true, data: { code: '482913', expires_at: Math.floor(Date.now() / 1000) + 300, port: 47615 } }
        throw rpcError(-32601, method)
      }
      return render(<OnboardingDialog step="pair" onClose={onClose} />)
    }

    it('the outdated browser disconnected: no "Extension updated"', async () => {
      const onClose = vi.fn()
      const view = welcome(onClose)
      await updateAndOpen(view.container)
      items = [{ ...OLD, revoked_at: NOW_S + 1 }, NEW]
      await poll()
      await waitFor(() => (reloadStep(view.container) ? null : view.container))
      await poll(2)
      expect(updated(view.container)).toBeNull()
      expect(onClose).not.toHaveBeenCalled()
    })

    it('the outdated browser reloads: "Extension updated", and OK closes the dialog', async () => {
      const onClose = vi.fn()
      const view = welcome(onClose)
      await updateAndOpen(view.container)
      items = [{ ...OLD, ext_version: '0.2.0' }, NEW]
      await poll()
      await waitFor(() => updated(view.container))
      click(await waitFor(() => $(view.container, '[data-part="ext-setup-ok"]')))
      await flush(2)
      expect(onClose).toHaveBeenCalled()
    })
  })
})
