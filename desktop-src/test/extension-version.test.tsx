// The browser may still run an older copy of the extension than the one Hermes set up (the folder was updated, but the
// browser loads the extension from another folder, or Reload was not pressed). `GET /devices` says which version each
// browser reported (`ext_version`, `null` for an extension that does not report it yet) and `GET /extension/setup`
// which one the plugin ships (`bundled_version`). "Connected browsers" then puts one line on that browser; after
// "Update the files", the Reload step is done only once a browser reports the version Hermes put in the folder.
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Device, ExtensionSetupResult, ExtensionSetupStatus, StatusResponse } from '../../shared/api-types'
import { PLUGIN_ID } from '../../shared/ids'
import { OnboardingDialog } from '../dialogs/onboarding'
import { LIVE_POLL_MS, olderExtension } from '../dialogs/onboarding/model'
import { RELOAD_AFTER_MS, scenarios } from '../dialogs/onboarding/preview.scenarios'
import { setPluginContext } from '../lib/ctx'
import { registerLocales } from './locales'
import enCommon from '../locales/en/common.json'
import enOnboarding from '../locales/en/onboarding.json'
import ptOnboarding from '../locales/pt-BR/onboarding.json'
import { $, $$, type FakeRest, installFakeRest, textOf } from './fake-rest'
import { advance, flush, render } from './render'
import { createMockCtx } from './sdk-mock'
import { ScenarioView } from '../preview/ScenarioView'
import { installScenario } from '../preview/scenario'
import type { Scenario as PreviewScenario } from '../components/scenario'

const L = (key: string, vars?: Record<string, string | number>) => textOf(enOnboarding, key, vars)
const P = (key: string, vars?: Record<string, string | number>) => textOf(ptOnboarding, key, vars)
const NOW_S = Math.floor(Date.now() / 1000)
const BUNDLED = '0.2.1'
const PATH = '/home-folder/ana/HermesTube Extension'
const CHROME = { key: 'chrome', name: 'Google Chrome', extensions_url: 'chrome://extensions/', sandbox: null, app_id: null, folder_visible: true } as const

function device(id: string, ext: string | null | undefined, over: Partial<Device> = {}): Device {
  return {
    id,
    name: `Browser ${id}`,
    created_at: NOW_S - 1000,
    last_seen: NOW_S - 30,
    revoked_at: null,
    origin: null,
    ...(ext === undefined ? {} : { ext_version: ext }),
    ...over
  }
}

function status(): StatusResponse {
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

let devices: Device[]
let setup: ExtensionSetupStatus
let rest: FakeRest

beforeEach(() => {
  devices = []
  setup = { state: 'installed', path: PATH, bundled_version: BUNDLED, installed_version: BUNDLED, platform: 'macos', browsers: [CHROME] }
  rest = installFakeRest({
    'GET /devices': () => ({ items: devices.map((d) => ({ ...d })) }),
    'GET /extension/setup': () => ({ ...setup }),
    'GET /demo': () => ({ loaded: false }),
    'GET /status': () => status(),
    'GET /channels': () => ({ items: [], total: 0 }),
    'GET /prefs/browser': () => ({ bar_position: 'left', only_favorites: false, home_enabled: false, home_replaces_youtube: false, updated_at: null }),
    'POST /pair/start': () => ({ code: '482913', expires_at: NOW_S + 300, port: 47615 })
  })
  const h = createMockCtx(PLUGIN_ID)
  setPluginContext(h.ctx)
  registerLocales(h.ctx)
})

const rowOf = (root: ParentNode, id: string) => $(root, `[data-part="device-row"][data-id="${id}"]`)
const noteOf = (root: ParentNode, id: string) => rowOf(root, id)?.querySelector('[data-part="device-outdated"]') ?? null

describe('Connected browsers: a browser with an older extension', () => {
  it('one line on the browser whose version differs from the shipped one (or that does not report it); none on the others', async () => {
    devices = [
      device('old', '0.2.0'),
      device('silent', null),
      device('same', BUNDLED),
      device('newer', '0.3.0'), // a newer copy than the plugin's: updating the files would go back
      device('unknown', undefined), // a plugin older than the report: nothing to compare
      device('gone', '0.1.0', { revoked_at: NOW_S - 60 })
    ]
    // the folder not updated yet (with it current, only Reload is left: ext-update-devices-line.test.tsx)
    setup = { ...setup, state: 'update_available', installed_version: '0.1.0' }
    const view = render(<OnboardingDialog onClose={() => undefined} />)
    await flush(14)
    expect(noteOf(view.container, 'old')?.textContent).toContain(L('devices.outdated', { version: '0.2.0' }))
    expect(noteOf(view.container, 'silent')?.textContent).toContain(L('devices.outdated_unknown'))
    expect(noteOf(view.container, 'same')).toBeNull()
    expect(noteOf(view.container, 'unknown')).toBeNull()
    // a revoked browser is not listed and gets no line
    expect(rowOf(view.container, 'gone')).toBeNull()
    expect($$(view.container, '[data-part="device-outdated"]')).toHaveLength(2)
    // the line says what to do and where the other folder shows up
    const text = L('devices.outdated', { version: '0.2.0' })
    expect(text).toContain(L('pair.setup.repair_action'))
    expect(text).toMatch(/Reload/)
    expect(text).toMatch(/Details/)
  })

  it('no line when the plugin ships no extension or its version could not be read', async () => {
    devices = [device('old', '0.2.0')]
    setup = { ...setup, state: 'unavailable', bundled_version: null }
    const view = render(<OnboardingDialog onClose={() => undefined} />)
    await flush(14)
    expect(rowOf(view.container, 'old')).not.toBeNull()
    expect(noteOf(view.container, 'old')).toBeNull()
    view.unmount()

    rest.routes['GET /extension/setup'] = () => {
      throw { code: 'internal', message: 'x' }
    }
    const again = render(<OnboardingDialog onClose={() => undefined} />)
    await flush(14)
    expect(rowOf(again.container, 'old')).not.toBeNull()
    expect(noteOf(again.container, 'old')).toBeNull()
  })

  it('the texts exist in both languages, plain (no dash)', () => {
    for (const k of ['devices.outdated', 'devices.outdated_unknown']) {
      expect(P(k, { version: '0.2.0' })).not.toBe(L(k, { version: '0.2.0' }))
      for (const s of [L(k, { version: '0.2.0' }), P(k, { version: '0.2.0' })]) expect(s).not.toMatch(/[\u2014\u2013]/)
    }
    expect(L('devices.outdated', { version: '0.2.0' })).toContain('0.2.0')
    expect(P('devices.outdated', { version: '0.2.0' })).toContain('0.2.0')
  })
})

describe('"Update the files": the Reload step', () => {
  const UPDATED: ExtensionSetupResult = {
    state: 'installed',
    action: 'updated',
    path: PATH,
    version: BUNDLED,
    opened: { extensions_page: true, folder: true },
    open_problem: null,
    platform: 'macos',
    browser: CHROME
  }

  const seed = () => ({
    view: 'pair' as const,
    pair: { phase: 'waiting' as const, code: '482913', expiresAt: Date.now() + 200_000, issuedAt: Date.now() - 1000, baseline: ['old'], channelsBefore: 0, setup: UPDATED }
  })

  const reloadStep = (root: ParentNode) => $$(root, '[data-part="ext-setup"] [data-part="steps"] li')[1] ?? null

  it('stays running while the browser reports the old version; "Extension updated" once it reports the one Hermes put there', async () => {
    vi.useFakeTimers()
    devices = [device('old', '0.2.0')]
    const view = render(<OnboardingDialog onClose={() => undefined} initial={seed()} />)
    await advance(10)
    expect(reloadStep(view.container)?.textContent).toContain(L('pair.setup.step_reload', { browser: 'Google Chrome' }))
    expect(reloadStep(view.container)?.getAttribute('data-status')).toBe('running')
    await advance(LIVE_POLL_MS * 2)
    expect(reloadStep(view.container)?.getAttribute('data-status')).toBe('running')

    // the person pressed Reload: the extension reports the new version on its next read
    devices = [device('old', BUNDLED)]
    await advance(LIVE_POLL_MS + 10)
    // the dialog says so and waits for OK
    expect($$(view.container, '[data-part="ext-setup-updated"]')[0]?.textContent).toContain(L('pair.setup.updated_title'))
    expect($$(view.container, '[data-part="ext-setup-ok"]')).toHaveLength(1)
  })

  it('an extension that does not report its version keeps the step running', async () => {
    vi.useFakeTimers()
    devices = [device('old', null)]
    const view = render(<OnboardingDialog onClose={() => undefined} initial={seed()} />)
    await advance(LIVE_POLL_MS * 3)
    expect(reloadStep(view.container)?.getAttribute('data-status')).toBe('running')
  })
})

describe('the comparison', () => {
  it('older or not reported → a line; same, newer or unknown → none', () => {
    expect(olderExtension('0.2.0', '0.2.1')).toBe(true)
    expect(olderExtension('0.9.9', '0.10.0')).toBe(true)
    expect(olderExtension(null, '0.2.1')).toBe(true)
    expect(olderExtension('0.2.1', '0.2.1')).toBe(false)
    expect(olderExtension('0.10.0', '0.9.9')).toBe(false)
    expect(olderExtension(undefined, '0.2.1')).toBe(false)
    expect(olderExtension('0.2.0', null)).toBe(false)
  })
})

describe('preview scenarios of the new notices', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  const pick = (id: string) => {
    const s = scenarios.find((x) => x.id === id)
    if (!s) throw new Error(`no scenario ${id}`)
    return s
  }

  it.each([
    ['onboarding-browser-prefs-restart', '[data-part="browser-prefs-restart"]', enCommon.update_restart],
    ['onboarding-devices-outdated', '[data-part="device-outdated"]', L('devices.outdated', { version: '0.1.9' })],
    ['onboarding-devices-reload-left', '[data-part="device-outdated"]', L('devices.reload_left')],
    ['onboarding-setup-updated-waiting', '[data-part="ext-setup"] [data-part="steps"] li[data-status="running"]', L('pair.setup.step_reload', { browser: 'Google Chrome' })],
    ['onboarding-setup-updated-reloaded', '[data-part="ext-setup"] [data-part="ext-setup-updated"]', L('pair.setup.updated_title')]
  ])('%s shows its notice, at the narrow and the wide width', async (id, selector, text) => {
    const s = pick(id) as unknown as PreviewScenario
    expect(s.widths).toEqual([420, 900])
    const runtime = installScenario(s, PLUGIN_ID)
    try {
      const v = render(<ScenarioView scenario={s} runtime={runtime} />)
      await flush(20)
      if (id === 'onboarding-setup-updated-reloaded') {
        // the browser was on the older copy when the files were written; the next read of the list reports the new one
        expect(v.container.querySelector('[data-part="ext-setup-updated"]')).toBeNull()
        await act(async () => {
          await advance(RELOAD_AFTER_MS + LIVE_POLL_MS)
        })
        await flush(20)
      }
      expect(v.container.querySelector('[data-preview-crash]')).toBeNull()
      const hits = $$(v.container, selector).map((el) => el.textContent ?? '')
      expect(hits.some((t) => t.includes(text))).toBe(true)
      v.unmount()
    } finally {
      runtime.dispose()
    }
  })
})
