// "In the browser" in the connection dialog (the one Manage opens from "Browser connected"): only with a paired browser;
// the bar position (YouTube's menu, docked on the right, off) and "only favorites in the browser" read GET /prefs/browser
// and write PATCH /prefs/browser (only the key that changed); a short note says the browser picks it up within half a
// minute; the home options of the next round are not shown; a failed write goes back and says so.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { BrowserPrefs, Device, StatusResponse } from '../../shared/api-types'
import { PLUGIN_ID } from '../../shared/ids'
import { OnboardingDialog } from '../dialogs/onboarding'
import { setPluginContext } from '../lib/ctx'
import { registerLocales } from './locales'
import enCommon from '../locales/en/common.json'
import enOnboarding from '../locales/en/onboarding.json'
import ptCommon from '../locales/pt-BR/common.json'
import ptOnboarding from '../locales/pt-BR/onboarding.json'
import { $, type FakeRest, buttonBy, installFakeRest, leafKeys, textOf } from './fake-rest'
import { advance, click, flush, render } from './render'
import { createMockCtx, sdkMock } from './sdk-mock'

// The base mock draws the SegmentedControl as an empty <div>; here it gets clickable options (like the real one).
vi.mock('@hermes/plugin-sdk', async (importOriginal) => {
  const mod = await importOriginal<Record<string, unknown>>()
  const { createElement } = await import('react')
  type Opt = { id: string; label: string }
  const SegmentedControl = ({ options, value, onChange, disabled }: { options: Opt[]; value: string; onChange: (id: string) => void; disabled?: boolean }) =>
    createElement(
      'div',
      { 'data-slot': 'segmented-control' },
      options.map((o) =>
        createElement('button', { key: o.id, type: 'button', 'aria-pressed': value === o.id, disabled, onClick: () => onChange(o.id) }, o.label)
      )
    )
  return { ...mod, SegmentedControl }
})

const L = (key: string, vars?: Record<string, string | number>) => textOf(enOnboarding, key, vars)
const C = (key: string, vars?: Record<string, string | number>) => textOf(enCommon, key, vars)
const NOW_S = Math.floor(Date.now() / 1000)

function device(id: string): Device {
  return { id, name: 'Chrome on the Mac', created_at: NOW_S - 1000, last_seen: NOW_S - 30, revoked_at: null, origin: null }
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

let prefs: BrowserPrefs
let devices: Device[]
let rest: FakeRest

beforeEach(() => {
  prefs = { bar_position: 'left', only_favorites: false, home_enabled: false, home_replaces_youtube: false, updated_at: null }
  devices = [device('dev_1')]
  rest = installFakeRest({
    'GET /devices': () => ({ items: devices }),
    'GET /demo': () => ({ loaded: false }),
    'GET /status': () => status(),
    'GET /channels': () => ({ items: [], total: 0 }),
    'GET /prefs/browser': () => ({ ...prefs }),
    'PATCH /prefs/browser': (req) => {
      prefs = { ...prefs, ...(req.body as Partial<BrowserPrefs>), updated_at: NOW_S }
      return { ...prefs }
    }
  })
  const h = createMockCtx(PLUGIN_ID)
  setPluginContext(h.ctx)
  registerLocales(h.ctx)
})

const section = (root: ParentNode) => $(root, '[data-part="browser-prefs"]')
const option = (root: ParentNode, label: string) => {
  const s = section(root)
  return s ? buttonBy(s, label) : null
}
const onlyFav = (root: ParentNode) => $<HTMLInputElement>(root, '[data-part="browser-prefs"] [data-part="browser-only-favorites"]') as HTMLInputElement | null

describe('In the browser', () => {
  it('shows with a paired browser, reads the stored choice, and has no home options', async () => {
    prefs.bar_position = 'right'
    const view = render(<OnboardingDialog onClose={() => undefined} />)
    await flush(12)
    const s = section(view.container)
    expect(s).not.toBeNull()
    expect(s?.textContent).toContain(L('browser.title'))
    expect(s?.textContent).toContain(L('browser.sync_note'))
    expect(option(view.container, L('browser.position_right'))?.getAttribute('aria-pressed')).toBe('true')
    expect(option(view.container, L('browser.position_left'))?.getAttribute('aria-pressed')).toBe('false')
    expect(option(view.container, L('browser.position_off'))).not.toBeNull()
    expect(onlyFav(view.container)?.checked).toBe(false)
    // round 3 options stay out of sight
    expect((s?.textContent ?? '').toLowerCase()).not.toContain('home')
  })

  it('is not there without a paired browser', async () => {
    devices = []
    const view = render(<OnboardingDialog onClose={() => undefined} />)
    await flush(12)
    expect(section(view.container)).toBeNull()
    expect(rest.callsTo('GET', '/prefs/browser')).toHaveLength(0)
  })

  it('a position click sends only that key; the switch sends only_favorites', async () => {
    const view = render(<OnboardingDialog onClose={() => undefined} />)
    await flush(12)
    click(option(view.container, L('browser.position_off')))
    expect(option(view.container, L('browser.position_off'))?.getAttribute('aria-pressed')).toBe('true') // optimistic
    await flush(12)
    expect(rest.callsTo('PATCH', '/prefs/browser').map((c) => c.body)).toEqual([{ bar_position: 'off' }])

    click(onlyFav(view.container))
    await flush(12)
    expect(rest.callsTo('PATCH', '/prefs/browser').map((c) => c.body)).toEqual([{ bar_position: 'off' }, { only_favorites: true }])
    expect(onlyFav(view.container)?.checked).toBe(true)
  })

  it('a failed write goes back and says so', async () => {
    rest.routes['PATCH /prefs/browser'] = () => {
      throw { code: 'busy', message: 'locked' }
    }
    const view = render(<OnboardingDialog onClose={() => undefined} />)
    await flush(12)
    click(option(view.container, L('browser.position_right')))
    await flush(12)
    expect(option(view.container, L('browser.position_left'))?.getAttribute('aria-pressed')).toBe('true')
    const last = sdkMock.notifications[sdkMock.notifications.length - 1]
    expect(last?.kind).toBe('error')
  })

  it('a failed read is an error with a retry, never a false default', async () => {
    let n = 0
    rest.routes['GET /prefs/browser'] = () => {
      n += 1
      if (n === 1) throw { code: 'internal', message: 'x' }
      return { ...prefs }
    }
    const view = render(<OnboardingDialog onClose={() => undefined} />)
    await flush(12)
    expect(section(view.container)?.textContent).toContain(L('browser.error'))
    expect(option(view.container, L('browser.position_left'))).toBeNull()
  })

  it('a route the running Hermes does not know yet (a bare 404) asks for a restart, with "Try again", and stays on screen', async () => {
    vi.useFakeTimers()
    sdkMock.queryRetries = true
    rest.routes['GET /prefs/browser'] = () => {
      throw new Error('404: {"detail":"Not Found"}')
    }
    const view = render(<OnboardingDialog onClose={() => undefined} />)
    await advance(10)
    const notice = () => $(view.container, '[data-part="browser-prefs"] [data-part="browser-prefs-restart"]')
    expect(notice()?.textContent).toContain(C('update_restart'))
    expect(option(view.container, L('browser.position_left'))).toBeNull()
    // the automatic re-reads never blank it out
    for (let i = 0; i < 12; i++) {
      await advance(700)
      expect(notice()).not.toBeNull()
    }
    // after the restart, "Try again" brings the controls
    rest.routes['GET /prefs/browser'] = () => ({ ...prefs })
    const retry = notice() ? buttonBy(notice() as HTMLElement, C('retry')) : null
    expect(retry).not.toBeNull()
    click(retry)
    await advance(10)
    expect(notice()).toBeNull()
    expect(option(view.container, L('browser.position_left'))).not.toBeNull()
  })

  it('the not_found envelope of an unknown route asks for a restart too', async () => {
    rest.routes['GET /prefs/browser'] = () => {
      throw { code: 'not_found', message: 'unknown route' }
    }
    const view = render(<OnboardingDialog onClose={() => undefined} />)
    await flush(12)
    expect($(view.container, '[data-part="browser-prefs-restart"]')?.textContent).toContain(C('update_restart'))
  })

  it('any other failed read keeps its error on screen while it is read again', async () => {
    vi.useFakeTimers()
    sdkMock.queryRetries = true
    rest.routes['GET /prefs/browser'] = () => {
      throw new Error('socket hang up')
    }
    const view = render(<OnboardingDialog onClose={() => undefined} />)
    let seen = false
    for (let i = 0; i < 40; i++) {
      await advance(250)
      const text = section(view.container)?.textContent ?? ''
      if (text.includes(L('browser.error'))) seen = true
      // once shown, the error never goes blank while the read is retried
      else if (seen) throw new Error(`the error went away after ${(i + 1) * 250} ms`)
    }
    expect(seen).toBe(true)
    expect($(view.container, '[data-part="browser-prefs-restart"]')).toBeNull()
  })

  it('a write that worked keeps the stored value even when the read after it fails', async () => {
    let failReads = false
    rest.routes['GET /prefs/browser'] = () => {
      if (failReads) throw { code: 'busy', message: 'locked' }
      return { ...prefs }
    }
    rest.routes['PATCH /prefs/browser'] = (req) => {
      prefs = { ...prefs, ...(req.body as Partial<BrowserPrefs>), updated_at: NOW_S }
      failReads = true
      return { ...prefs }
    }
    const view = render(<OnboardingDialog onClose={() => undefined} />)
    await flush(12)
    expect(onlyFav(view.container)?.checked).toBe(false)
    click(onlyFav(view.container))
    await flush(14)
    expect(prefs.only_favorites).toBe(true)
    expect(onlyFav(view.container)?.checked).toBe(true)
    click(option(view.container, L('browser.position_right')))
    await flush(14)
    expect(prefs.bar_position).toBe('right')
    expect(option(view.container, L('browser.position_right'))?.getAttribute('aria-pressed')).toBe('true')
    expect(onlyFav(view.container)?.checked).toBe(true)
  })

  it('"only favorites" means what the extension means: favorite folders with everything in them, plus the Favorites tab', () => {
    expect(L('browser.only_favorites_hint')).toMatch(/favorite folders with everything in them/i)
    expect(L('browser.only_favorites_hint')).toMatch(/Favorites tab/)
    expect(textOf(ptOnboarding, 'browser.only_favorites_hint')).toMatch(/pastas favoritas com tudo o que há nelas/i)
    expect(textOf(ptOnboarding, 'browser.only_favorites_hint')).toMatch(/aba Favoritos/)
  })

  it('the texts exist in both languages with the same keys', () => {
    const en = leafKeys((enOnboarding as Record<string, unknown>).browser)
    const pt = leafKeys((ptOnboarding as Record<string, unknown>).browser)
    expect(en.length).toBeGreaterThan(5)
    expect(pt.sort()).toEqual(en.sort())
    expect(textOf(ptCommon, 'update_restart')).not.toBe(C('update_restart'))
    for (const s of [C('update_restart'), textOf(ptCommon, 'update_restart')]) expect(s).not.toMatch(/[\u2014\u2013]/)
  })
})
