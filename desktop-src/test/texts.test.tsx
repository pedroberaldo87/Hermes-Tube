// Interface texts served by the plugin (`GET /texts`) instead of shipped in plugin.js: register() asks nothing; the
// first surface asks for the app's language once; loading and error states read right in both languages with only the
// embedded strings; a failure is tried again once, then "Try again"; a language switch asks for the other language
// once; a key the texts lack (plugin.js and texts from different versions) never shows as a technical key; the request
// travels like every other Desktop call (`ctx.rest`), so a Hermes on another computer serves both.
import type { ReactElement } from 'react'
import { act } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DESKTOP_ROUTES, PLUGIN_ID } from '../../shared/ids'
import { tNow, useT } from '../lib/i18n'
import { TEXTS_CONFIRM_MS, TEXTS_RETRY_MS, textsState } from '../lib/texts'
import plugin from '../main'
import { technicalKeys, textsAnswer } from './locales'
import { click, render } from './render'
import { createMockCtx, host, sdkMock } from './sdk-mock'

const STATUS = {
  new_total: 0,
  new_by_tab: [],
  fav_new: [],
  ext_endpoint_up: true,
  last_rss_at: null,
  refresh_running: false,
  queue_pending: 0,
  search_pending: 0,
  devices_online: 0,
  ext_port: null,
  rss_down_since: null,
  rss_fallback_channels: 0
}

const EXTRAS = { honest_thumbnails: false, hn_lens: false, hn_channels: false, import_lists: false, hn_dataset_ready: false, hn_video_count: 0, hn_credit: '' }

type TextsAnswer = (locale: string) => unknown

/** Backend: `/status`, `/extras` and the rest empty; `/texts` through `texts` (default: the files). */
function backend(texts: TextsAnswer = (locale) => ({ ok: true, data: textsAnswer(locale as 'en' | 'pt-BR') })) {
  sdkMock.restHandler = (path) => {
    if (path.startsWith('/texts')) return texts(new URLSearchParams(path.split('?')[1] ?? '').get('locale') ?? '')
    if (path.startsWith('/status')) return { ok: true, data: STATUS }
    if (path.startsWith('/extras')) return { ok: true, data: EXTRAS }
    return { ok: true, data: { items: [], devices: [] } }
  }
}

const textCalls = () => sdkMock.restCalls.filter((c) => c.path.startsWith('/texts')).map((c) => c.path)

let handle: ReturnType<typeof createMockCtx>
const byArea = (area: string) => handle.registrations.filter((r) => r.area === area)
const page = () => render(byArea('routes')[0].render() as ReactElement)

/** Waits (real time, inside act) until `ready()` is truthy; fails after `ms`. */
async function until<T>(ready: () => T | null | undefined | false, ms = 4000): Promise<T> {
  const end = Date.now() + ms
  for (;;) {
    const got = ready()
    if (got) return got
    if (Date.now() > end) throw new Error('until: timed out')
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10))
    })
  }
}

beforeEach(() => {
  backend()
  handle = createMockCtx(PLUGIN_ID)
  plugin.register(handle.ctx)
})

describe('technicalKeys (negative proof)', () => {
  it('finds a key as a whole text, inside a sentence and in a title', () => {
    const div = document.createElement('div')
    div.innerHTML = '<p>onboarding.pair.setup.title</p><span>Step: home.empty.tab_title.</span><b title="common.retry">x</b><i>Fine text.</i>'
    expect(technicalKeys(div).sort()).toEqual(['common.retry', 'home.empty.tab_title', 'onboarding.pair.setup.title'].sort())
  })
})

describe('register', () => {
  it('asks for no text (no network) and registers only the few embedded strings', () => {
    expect(sdkMock.restCalls).toEqual([])
    const bundles = sdkMock.i18nBundles.get(PLUGIN_ID) ?? {}
    expect(Object.keys(bundles.en ?? {}).sort()).toEqual(['chrome', 'common', 'panes'])
    expect(Object.keys(bundles['pt-br'] ?? {}).sort()).toEqual(['chrome', 'common', 'panes'])
    // the labels register() needs are there in both languages
    expect(tNow('common', 'plugin_name')).toBe('HermesTube')
    expect(byArea('palette').every((p) => p.data.label && !/^(chrome|panes|common)\./.test(p.data.label))).toBe(true)
  })
})

describe('loading', () => {
  it('the first surface asks for the app language once, the others share it; the page shows real text', async () => {
    const chip = render(byArea('statusBar.right')[0].render() as ReactElement)
    const pane = render(byArea('panes')[0].render() as ReactElement)
    const view = page()
    await until(() => view.container.querySelector('[data-part="plugin-gate"], [data-section]') || textsState('en').status === 'ready')
    await until(() => !view.container.querySelector('[data-part="texts-gate"]'))
    expect(textCalls()).toEqual(['/texts?locale=en'])
    // same transport as every other call: ctx.rest with the plugin-relative path and GET
    const call = sdkMock.restCalls.find((c) => c.path.startsWith('/texts'))
    expect(call?.opts?.method).toBe('GET')
    expect(textsState('en').version).toBe('0.0.0-test')
    expect(technicalKeys(view.container)).toEqual([])
    expect(technicalKeys(pane.container)).toEqual([])
    expect(technicalKeys(chip.container)).toEqual([])
  })

  it('while the texts have not arrived: the loading state the screens use, in the app language, never a key', async () => {
    let answer: (v: unknown) => void = () => undefined
    backend(() => new Promise((r) => (answer = r)))
    act(() => sdkMock.locale.set('pt-br'))
    const view = page()
    const gate = await until(() => view.container.querySelector('[data-part="texts-gate"][data-state="loading"]'))
    expect(gate.textContent).toContain('Carregando…')
    expect(technicalKeys(view.container)).toEqual([])
    // the chip stays out of the way until then
    const chip = render(byArea('statusBar.right')[0].render() as ReactElement)
    expect(chip.container.querySelector('[data-status-chip]')).toBeNull()
    answer({ ok: true, data: textsAnswer('pt-BR') })
    await until(() => !view.container.querySelector('[data-part="texts-gate"]'))
    expect(textCalls()).toEqual(['/texts?locale=pt-BR'])
    expect(technicalKeys(view.container)).toEqual([])
    await until(() => chip.container.querySelector('[data-status-chip]'))
  })

  it('a failure is tried again once, shortly; then the error with "Try again", which asks again', async () => {
    let fail = true
    backend((locale) => (fail ? Promise.reject(new Error('gateway unreachable')) : { ok: true, data: textsAnswer(locale as 'en') }))
    const view = page()
    const err = await until(() => view.container.querySelector('[data-part="texts-gate"][data-state="error"]'))
    expect(textCalls()).toHaveLength(2)
    expect(err.textContent).toContain('Something went wrong')
    expect(err.textContent).toContain("HermesTube couldn't load its texts from Hermes.")
    expect(technicalKeys(view.container)).toEqual([])
    fail = false
    const retry = await until(() => [...err.querySelectorAll('button')].find((b) => b.textContent === 'Try again'))
    click(retry)
    await until(() => !view.container.querySelector('[data-part="texts-gate"]'))
    expect(textCalls()).toHaveLength(3)
    expect(technicalKeys(view.container)).toEqual([])
  })

  it('the second try waits TEXTS_RETRY_MS', async () => {
    vi.useFakeTimers()
    backend(() => Promise.reject(new Error('down')))
    const view = page()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(textCalls()).toHaveLength(1)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(TEXTS_RETRY_MS - 50)
    })
    expect(textCalls()).toHaveLength(1)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100)
    })
    expect(textCalls()).toHaveLength(2)
    expect(view.container.querySelector('[data-part="texts-gate"][data-state="error"]')).not.toBeNull()
  })

  it('the error state reads in Portuguese with the app in Portuguese', async () => {
    backend(() => Promise.reject(new Error('down')))
    act(() => sdkMock.locale.set('pt-br'))
    const view = page()
    const err = await until(() => view.container.querySelector('[data-part="texts-gate"][data-state="error"]'))
    expect(err.textContent).toContain('Algo deu errado')
    expect(err.textContent).toContain('O HermesTube não conseguiu carregar os textos do Hermes.')
    expect(err.textContent).toContain('Tentar de novo')
  })

  it('the code running in Hermes does not have the route yet (`unknown route`): no second try, asks for a restart', async () => {
    backend(() => ({ ok: false, error: { code: 'not_found', message: 'unknown route' } }))
    const view = page()
    // `/status` here never brings texts: the notice comes once that is confirmed (TEXTS_CONFIRM_MS)
    const err = await until(
      () => view.container.querySelector('[data-part="texts-gate"][data-state="error"]'),
      TEXTS_CONFIRM_MS + 4000
    )
    expect(textCalls()).toHaveLength(1)
    expect(err.textContent).toContain('Restart Hermes to finish updating HermesTube.')
  })

  it('Hermes on another computer: the same ctx.rest call (no other address, no fetch of its own)', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    act(() => host.state.connectionId.set('remote-1'))
    const view = page()
    await until(() => !view.container.querySelector('[data-part="texts-gate"]'))
    expect(textCalls()).toEqual(['/texts?locale=en'])
    expect(fetchSpy).not.toHaveBeenCalled()
    fetchSpy.mockRestore()
    act(() => host.state.connectionId.set(null))
  })
})

describe('language switch', () => {
  it('asks for the other language once and keeps both', async () => {
    const view = page()
    await until(() => textsState('en').status === 'ready')
    act(() => sdkMock.locale.set('pt-br'))
    await until(() => textsState('pt-BR').status === 'ready')
    await until(() => !view.container.querySelector('[data-part="texts-gate"]'))
    act(() => sdkMock.locale.set('en'))
    act(() => sdkMock.locale.set('pt-br'))
    await until(() => !view.container.querySelector('[data-part="texts-gate"]'))
    expect(textCalls()).toEqual(['/texts?locale=en', '/texts?locale=pt-BR'])
    expect(technicalKeys(view.container)).toEqual([])
  })
})

describe('texts from another plugin version', () => {
  function Probe() {
    const t = useT('onboarding')
    const c = useT()
    return (
      <div>
        <span data-k="gone">{t('pair.setup.title')}</span>
        <span data-k="kept">{c('retry')}</span>
        <span data-k="error">{c('errors.not_a_code')}</span>
      </div>
    )
  }

  it('a key the loaded texts lack shows nothing, never the technical key (React and tNow)', async () => {
    backend((locale) => {
      const data = textsAnswer(locale as 'en', '9.9.9')
      delete (data.namespaces.onboarding as Record<string, unknown>).pair
      return { ok: true, data }
    })
    const view = page()
    await until(() => textsState('en').status === 'ready')
    expect(textsState('en').version).toBe('9.9.9')
    const probe = render(<Probe />)
    expect(probe.container.querySelector('[data-k="gone"]')?.textContent).toBe('')
    expect(probe.container.querySelector('[data-k="kept"]')?.textContent).toBe('Try again')
    expect(probe.container.querySelector('[data-k="error"]')?.textContent).toBe('')
    expect(tNow('onboarding', 'pair.setup.title')).toBe('')
    expect(probe.container.textContent).not.toMatch(/onboarding\.|common\./)
    expect(technicalKeys(view.container)).toEqual([])
  })

  it('an answer for another language than asked is refused (error state, no mixed texts)', async () => {
    backend(() => ({ ok: true, data: textsAnswer('pt-BR') }))
    const view = page()
    await until(() => view.container.querySelector('[data-part="texts-gate"][data-state="error"]'))
    expect(textsState('en').status).toBe('error')
  })
})

describe('the page route still opens the single page', () => {
  it('route path unchanged', () => {
    expect(byArea('routes').map((r) => r.data.path)).toEqual([DESKTOP_ROUTES.home])
  })
})
