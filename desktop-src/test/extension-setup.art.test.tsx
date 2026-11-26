// "Set up the extension": the gesture the browser still needs is shown with a drawing of where to click, only for the
// current step (Developer mode → the switch; drag the folder → Load unpacked and the drop area; Reload after an update →
// the Reload button on the HermesTube card). One drawing at a time; the person moves between the steps; nothing is
// drawn before the first click or once the Reload was seen. Labels follow the app language and the chosen browser.
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Device, ExtensionBrowser, ExtensionSetupResult, ExtensionSetupStatus } from '../../shared/api-types'
import { PLUGIN_ID } from '../../shared/ids'
import { LIVE_POLL_MS } from '../dialogs/onboarding/model'
import { ExtensionSetup } from '../dialogs/onboarding/setup'
import { setPluginContext } from '../lib/ctx'
import { registerLocales } from './locales'
import { $windowVisible } from '../lib/status'
import enJson from '../locales/en/onboarding.json'
import ptJson from '../locales/pt-BR/onboarding.json'
import { textOf } from './fake-rest'
import { advance, click, flush, render } from './render'
import { createMockCtx, sdkMock } from './sdk-mock'

const L = (key: string, vars?: Record<string, string | number>) => textOf(enJson, key, vars)
const P = (key: string, vars?: Record<string, string | number>) => textOf(ptJson, key, vars)

const NOW_S = 1_762_700_000
const PATH = '/home-folder/ana/HermesTube Extension'
const NAMES: Record<string, [string, string]> = {
  chrome: ['Google Chrome', 'chrome://extensions/'],
  edge: ['Microsoft Edge', 'edge://extensions/'],
  opera: ['Opera', 'opera://extensions/']
}
const browserOf = (key: 'chrome' | 'edge' | 'opera'): ExtensionBrowser => ({
  key,
  name: NAMES[key][0],
  extensions_url: NAMES[key][1],
  sandbox: null,
  app_id: null,
  folder_visible: true
})
const CHROME = browserOf('chrome')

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

function backend(routes: Record<string, unknown>) {
  sdkMock.restHandler = (path, opts) => {
    const key = `${String(opts?.method ?? 'GET').toUpperCase()} ${path.split('?')[0]}`
    if (!(key in routes)) return { ok: false, error: { code: 'not_found', message: `no route ${key}` } }
    const route = routes[key]
    return Promise.resolve(typeof route === 'function' ? (route as () => unknown)() : route).then((data) => ({ ok: true, data }))
  }
}

const $ = (root: ParentNode, sel: string) => root.querySelector(sel)
const $$ = (root: ParentNode, sel: string) => [...root.querySelectorAll(sel)]
const arts = (root: ParentNode) => $$(root, 'svg[data-part="ext-art"]')
const stepOf = (root: ParentNode, id: string) => $(root, `[data-part="steps"] li[data-step="${id}"]`)
const statuses = (root: ParentNode) => $$(root, '[data-part="ext-setup"] [data-part="steps"] li').map((li) => li.getAttribute('data-status'))
const next = (root: ParentNode) => $(root, '[data-part="ext-setup-step-next"]')
const back = (root: ParentNode) => $(root, '[data-part="ext-setup-step-back"]')
const svgTexts = (root: ParentNode) => $$(root, 'svg[data-part="ext-art"] text').map((t) => t.textContent ?? '')

async function afterClick(status: ExtensionSetupStatus, result: ExtensionSetupResult, extra: Record<string, unknown> = {}) {
  backend({ 'GET /extension/setup': status, 'POST /extension/setup': result, ...extra })
  const view = render(<ExtensionSetup connected={false} />)
  await flush(10)
  expect(arts(view.container)).toHaveLength(0) // nothing drawn before the first click
  click($(view.container, '[data-part="ext-setup-action"]'))
  click($(view.container, '[data-part="ext-setup-go"]'))
  await flush(10)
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

describe('the drawing of the current step', () => {
  it('Developer mode first: one drawing, in that step, with the browser\'s label and the plugin\'s version nowhere else', async () => {
    const view = await afterClick(statusOf(), resultOf())
    expect(statuses(view.container)).toEqual(['done', 'running', 'waiting', 'waiting'])
    expect(arts(view.container)).toHaveLength(1)
    const dev = stepOf(view.container, 'dev')!
    expect($(dev, 'svg[data-part="ext-art"]')?.getAttribute('data-art')).toBe('dev')
    expect($(dev, 'svg')?.getAttribute('aria-label')).toBe(L('pair.setup.art.dev_label', { dev: L('pair.setup.browsers.chrome.dev') }))
    expect(svgTexts(view.container)).toContain(L('pair.setup.browsers.chrome.dev'))
    expect($(stepOf(view.container, 'drag')!, 'svg')).toBeNull()
    expect(back(view.container)).toBeNull()
  })

  it('"Done, next step" moves the drawing to the drag step; back and forth; the code step has none', async () => {
    const view = await afterClick(statusOf(), resultOf())
    expect(next(view.container)?.textContent).toContain(L('pair.setup.art.next'))
    click(next(view.container))
    expect(statuses(view.container)).toEqual(['done', 'done', 'running', 'waiting'])
    expect(arts(view.container)).toHaveLength(1)
    const drag = stepOf(view.container, 'drag')!
    expect($(drag, 'svg')?.getAttribute('data-art')).toBe('load')
    expect(svgTexts(view.container)).toEqual(expect.arrayContaining([L('pair.setup.browsers.chrome.load'), L('pair.setup.art.folder')]))
    expect($(stepOf(view.container, 'dev')!, 'svg')).toBeNull()

    click(back(view.container))
    expect(statuses(view.container)).toEqual(['done', 'running', 'waiting', 'waiting'])
    expect($(stepOf(view.container, 'dev')!, 'svg')?.getAttribute('data-art')).toBe('dev')

    click(next(view.container))
    click(next(view.container))
    expect(statuses(view.container)).toEqual(['done', 'done', 'done', 'running'])
    expect(arts(view.container)).toHaveLength(0)
    expect(next(view.container)).toBeNull()
    expect(back(view.container)?.textContent).toContain(L('pair.setup.art.back'))
  })

  it('PT-BR + Opera: the drawing uses Opera\'s names in Portuguese', async () => {
    sdkMock.locale.set('pt-BR')
    const opera = browserOf('opera')
    const view = await afterClick(statusOf({ browsers: [opera] }), resultOf({ browser: opera }))
    expect(svgTexts(view.container)).toEqual(expect.arrayContaining([P('pair.setup.art.title'), P('pair.setup.browsers.opera.dev')]))
    expect($(view.container, 'svg[data-part="ext-art"]')?.getAttribute('aria-label')).toBe(
      P('pair.setup.art.dev_label', { dev: P('pair.setup.browsers.opera.dev') })
    )
    click(next(view.container))
    expect(svgTexts(view.container)).toEqual(expect.arrayContaining([P('pair.setup.browsers.opera.load'), P('pair.setup.art.pack')]))
  })

  it('Edge keeps Developer mode in a side panel: no top-right drawing for it, the drag drawing still shows', async () => {
    const edge = browserOf('edge')
    const view = await afterClick(statusOf({ browsers: [edge] }), resultOf({ browser: edge }))
    expect(stepOf(view.container, 'dev')?.getAttribute('data-status')).toBe('running')
    expect(arts(view.container)).toHaveLength(0)
    expect(next(view.container)).not.toBeNull()
    click(next(view.container))
    expect($(stepOf(view.container, 'drag')!, 'svg')?.getAttribute('data-art')).toBe('load')
  })

  it('after an update: the Reload drawing (with the version written) while the browser has not reloaded; then "Extension updated"', async () => {
    let items: Device[] = [{ id: 'd1', name: 'Chrome — macOS', created_at: NOW_S - 9_000, last_seen: NOW_S - 5, revoked_at: null, origin: null, ext_version: '0.1.0' }]
    const view = await afterClick(
      statusOf({ state: 'update_available', installed_version: '0.1.0' }),
      resultOf({ action: 'updated' }),
      { 'GET /devices': () => ({ items }) }
    )
    await flush(10)
    expect(statuses(view.container)).toEqual(['done', 'running'])
    expect(arts(view.container)).toHaveLength(1)
    const reload = stepOf(view.container, 'reload')!
    expect($(reload, 'svg')?.getAttribute('data-art')).toBe('reload')
    expect(svgTexts(reload)).toContain('0.2.0')
    expect(next(view.container)).toBeNull()
    items = [{ ...items[0], ext_version: '0.2.0' }]
    await act(async () => {
      await advance(LIVE_POLL_MS)
    })
    await flush(5)
    expect($(view.container, '[data-part="ext-setup-updated"]')?.textContent).toContain(L('pair.setup.updated_title'))
    expect(statuses(view.container)).toEqual([])
    expect(arts(view.container)).toHaveLength(0)
  })

  it('nothing drawn on the other screens of the setup part (offer, ready, not ours)', async () => {
    for (const status of [statusOf(), statusOf({ state: 'installed', installed_version: '0.2.0' }), statusOf({ state: 'not_ours' })]) {
      backend({ 'GET /extension/setup': status })
      const view = render(<ExtensionSetup connected={false} />)
      await flush(10)
      expect(arts(view.container)).toHaveLength(0)
      view.unmount()
    }
  })
})

describe('the step buttons texts', () => {
  it('both languages', () => {
    expect(L('pair.setup.art.next')).toBe('Done, next step')
    expect(P('pair.setup.art.next')).toBe('Feito, próximo passo')
    expect(L('pair.setup.art.back')).toBe('Previous step')
    expect(P('pair.setup.art.back')).toBe('Passo anterior')
  })
})
