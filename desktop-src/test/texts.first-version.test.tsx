// Updating from the first version with Hermes open: Hermes keeps the REST router it loaded at start, which mounted
// one route per entry of the first version's table. The new code answers every one of those routes, but a route
// added since (`GET /texts`) is FastAPI's bare 404, which the Desktop reports as `404: {"detail":"Not Found"}`
// (sometimes wrapped by its IPC bridge). The texts then come through `GET /status?texts=<locale>`, a route the first
// version mounts. Right after the update lands, one of the first answers may still come from the old code (no texts):
// `/status?texts=` is asked again for a few seconds. Only when it keeps bringing no texts (the code running is still
// the first version's) the screen asks for a restart; it never says the texts could not be loaded. Other failures
// keep the one quick new try and "Try again".
import type { ReactElement } from 'react'
import { act } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { PLUGIN_ID } from '../../shared/ids'
import { $texts, TEXTS_CONFIRM_MS, TEXTS_RETRY_MS, textsState } from '../lib/texts'
import plugin from '../main'
import { technicalKeys, textsAnswer } from './locales'
import { click, render } from './render'
import { createMockCtx, sdkMock } from './sdk-mock'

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

/** REST routes added after the first version: the router a Hermes left open across the update does not have them. */
const ADDED_SINCE = ['/texts', '/prefs/browser']

/** How the Desktop's `ctx.rest` rejects on FastAPI's 404 for a route the router does not have. */
const BARE_404 = '404: {"detail":"Not Found"}'
const BARE_404_IPC = `Error invoking remote method 'hermes:api': Error: ${BARE_404}`

type StatusAnswer = (texts: string | null) => unknown

/** The current code answers `GET /status?texts=` (the texts of the asked locale next to the counters). */
const currentCode: StatusAnswer = (texts) => {
  if (texts === null) return { ok: true, data: STATUS }
  const folder = (['en', 'pt-BR'] as const).find((l) => l.toLowerCase() === texts.toLowerCase())
  if (!folder) return { ok: false, error: { code: 'invalid', message: 'texts must be one of en, pt-BR', details: { field: 'texts' } } }
  return { ok: true, data: { ...STATUS, texts: textsAnswer(folder) } }
}

/** The first version's code (its reload was refused): `/status` ignores `texts`. */
const firstVersionCode: StatusAnswer = () => ({ ok: true, data: STATUS })

/** A Hermes that still holds the first version's router, over the code `status` stands for. */
function firstVersionRouter(status: StatusAnswer = currentCode, missing: string = BARE_404) {
  sdkMock.restHandler = (path) => {
    const [route, qs = ''] = path.split('?')
    if (ADDED_SINCE.some((r) => route === r)) return Promise.reject(new Error(missing))
    if (route === '/status') return status(new URLSearchParams(qs).get('texts'))
    if (route === '/extras') return { ok: true, data: EXTRAS }
    return { ok: true, data: { items: [], devices: [] } }
  }
}

const calls = () => sdkMock.restCalls.map((c) => c.path).filter((p) => p.startsWith('/texts') || p.includes('texts='))
const statusCalls = () => calls().filter((p) => p.startsWith('/status'))

/** Long enough for the confirmation of a missing `texts` (TEXTS_CONFIRM_MS) on a busy machine. */
const CONFIRM_WAIT_MS = TEXTS_CONFIRM_MS + 4000

let handle: ReturnType<typeof createMockCtx>
const page = () => render(handle.registrations.filter((r) => r.area === 'routes')[0].render() as ReactElement)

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

const gate = (view: { container: HTMLElement }, state: string) =>
  view.container.querySelector(`[data-part="texts-gate"][data-state="${state}"]`)

beforeEach(() => {
  firstVersionRouter()
  handle = createMockCtx(PLUGIN_ID)
  plugin.register(handle.ctx)
})

describe('the first version router over the current code', () => {
  it('GET /texts is a bare 404: the texts come through GET /status?texts=, the page shows real text', async () => {
    const view = page()
    await until(() => textsState('en').status === 'ready')
    await until(() => !view.container.querySelector('[data-part="texts-gate"]'))
    expect(calls()).toEqual(['/texts?locale=en', '/status?texts=en'])
    const fallback = sdkMock.restCalls.find((c) => c.path === '/status?texts=en')
    expect(fallback?.opts?.method).toBe('GET')
    expect(textsState('en').version).toBe('0.0.0-test')
    expect(technicalKeys(view.container)).toEqual([])
  })

  it('the same in Portuguese, with the 404 wrapped by the Desktop IPC bridge', async () => {
    firstVersionRouter(currentCode, BARE_404_IPC)
    act(() => sdkMock.locale.set('pt-br'))
    const view = page()
    await until(() => textsState('pt-BR').status === 'ready')
    await until(() => !view.container.querySelector('[data-part="texts-gate"]'))
    expect(calls()).toEqual(['/texts?locale=pt-BR', '/status?texts=pt-BR'])
    expect(technicalKeys(view.container)).toEqual([])
  })

  it("the plugin's own `unknown route` envelope for /texts takes the same way", async () => {
    sdkMock.restHandler = (path) => {
      const [route, qs = ''] = path.split('?')
      if (route === '/texts') return { ok: false, error: { code: 'not_found', message: 'unknown route' } }
      if (route === '/status') return currentCode(new URLSearchParams(qs).get('texts'))
      return { ok: true, data: { items: [], devices: [] } }
    }
    page()
    await until(() => textsState('en').status === 'ready')
    expect(calls()).toEqual(['/texts?locale=en', '/status?texts=en'])
  })

  it('a language switch takes the same way for the other language, once', async () => {
    const view = page()
    await until(() => textsState('en').status === 'ready')
    act(() => sdkMock.locale.set('pt-br'))
    await until(() => textsState('pt-BR').status === 'ready')
    await until(() => !view.container.querySelector('[data-part="texts-gate"]'))
    expect(calls()).toEqual(['/texts?locale=en', '/status?texts=en', '/texts?locale=pt-BR', '/status?texts=pt-BR'])
  })

  it('a /status answer with texts of another language is refused (no mixed texts)', async () => {
    firstVersionRouter(() => ({ ok: true, data: { ...STATUS, texts: textsAnswer('pt-BR') } }))
    const view = page()
    await until(() => gate(view, 'error'))
    expect(textsState('en').status).toBe('error')
  })
})

describe('no texts through /status either', () => {
  it('the code running is still the first version (no `texts` in /status): asked again, then the restart notice within the limit', async () => {
    firstVersionRouter(firstVersionCode)
    const t0 = Date.now()
    const view = page()
    const err = await until(() => gate(view, 'error'), CONFIRM_WAIT_MS)
    const elapsed = Date.now() - t0
    expect(err.textContent).toContain('Restart Hermes to finish updating HermesTube.')
    expect(err.textContent).not.toContain("couldn't load its texts")
    // confirmed over a few seconds (the plugin's code check runs every 2 s), never past the limit
    expect(elapsed).toBeGreaterThanOrEqual(TEXTS_CONFIRM_MS - 1500)
    expect(elapsed).toBeLessThan(TEXTS_CONFIRM_MS + 3000)
    expect(statusCalls().length).toBeGreaterThanOrEqual(4)
    expect(calls()[0]).toBe('/texts?locale=en')
    const asked = calls().length
    await act(async () => {
      await new Promise((r) => setTimeout(r, TEXTS_RETRY_MS + 400))
    })
    expect(calls()).toHaveLength(asked) // no second try after the notice
  })

  it('/status is missing too: restart notice in the app language', async () => {
    sdkMock.restHandler = () => Promise.reject(new Error(BARE_404))
    act(() => sdkMock.locale.set('pt-br'))
    const view = page()
    const err = await until(() => gate(view, 'error'))
    expect(err.textContent).toContain('Reinicie o Hermes para terminar de atualizar o HermesTube.')
    expect(err.textContent).not.toContain('não conseguiu carregar os textos')
  })

  it('"Try again" after a restart reads /texts again (Hermes now has the route)', async () => {
    firstVersionRouter(firstVersionCode)
    const view = page()
    const err = await until(() => gate(view, 'error'), CONFIRM_WAIT_MS)
    const asked = calls().length
    sdkMock.restHandler = (path) => {
      if (path.startsWith('/texts')) return { ok: true, data: textsAnswer('en') }
      if (path.startsWith('/status')) return { ok: true, data: STATUS }
      return { ok: true, data: { items: [], devices: [] } }
    }
    const retry = await until(() => [...err.querySelectorAll('button')].find((b) => b.textContent === 'Try again'))
    click(retry)
    await until(() => !view.container.querySelector('[data-part="texts-gate"]'))
    expect(calls().slice(asked)).toEqual(['/texts?locale=en'])
  })
})

describe('the update lands while the screen opens', () => {
  /** The first `old` answers of `/status?texts=` come from the generation being swapped out (no texts). */
  function swapping(old: number) {
    let asked = 0
    firstVersionRouter((texts) => {
      if (texts === null) return currentCode(null)
      asked++
      return asked <= old ? firstVersionCode(texts) : currentCode(texts)
    })
  }

  /** Every state the English texts went through. */
  function track(): string[] {
    const seen: string[] = []
    const off = $texts.subscribe((all) => {
      if (seen[seen.length - 1] !== all.en.status) seen.push(all.en.status)
    })
    offs.push(off)
    return seen
  }
  const offs: Array<() => void> = []

  it('the old code answers first, the new one right after: the page loads with no restart notice', async () => {
    swapping(1)
    const seen = track()
    const view = page()
    await until(() => textsState('en').status === 'ready', CONFIRM_WAIT_MS)
    await until(() => !view.container.querySelector('[data-part="texts-gate"]'))
    expect(seen).not.toContain('error')
    expect(view.container.textContent).not.toContain('Restart Hermes')
    expect(calls()).toEqual(['/texts?locale=en', '/status?texts=en', '/status?texts=en'])
    expect(technicalKeys(view.container)).toEqual([])
    offs.splice(0).forEach((off) => off())
  })

  it('a few seconds of old answers (a slow swap) still end on the page, not on the notice', async () => {
    swapping(4)
    const seen = track()
    const view = page()
    await until(() => textsState('en').status === 'ready', CONFIRM_WAIT_MS)
    await until(() => !view.container.querySelector('[data-part="texts-gate"]'))
    expect(seen).not.toContain('error')
    expect(statusCalls()).toHaveLength(5)
    offs.splice(0).forEach((off) => off())
  })
})

describe('other failures keep the quick new try', () => {
  it('/texts missing and /status unreachable: tried again once, then "Try again" with the usual message', async () => {
    let down = true
    sdkMock.restHandler = (path) => {
      const [route, qs = ''] = path.split('?')
      if (route === '/texts') return Promise.reject(new Error(BARE_404))
      if (route === '/status') return down ? Promise.reject(new Error('gateway unreachable')) : currentCode(new URLSearchParams(qs).get('texts'))
      return { ok: true, data: { items: [], devices: [] } }
    }
    const view = page()
    const err = await until(() => gate(view, 'error'))
    expect(calls().filter((p) => p.startsWith('/status'))).toHaveLength(2)
    expect(err.textContent).toContain("HermesTube couldn't load its texts from Hermes.")
    down = false
    const retry = await until(() => [...err.querySelectorAll('button')].find((b) => b.textContent === 'Try again'))
    click(retry)
    await until(() => !view.container.querySelector('[data-part="texts-gate"]'))
    expect(textsState('en').status).toBe('ready')
  })

  it('/texts answers `internal`: no /status detour, tried again once, then the usual message', async () => {
    sdkMock.restHandler = (path) => {
      if (path.startsWith('/texts')) return { ok: false, error: { code: 'internal', message: 'internal error' } }
      if (path.startsWith('/status')) return currentCode(null)
      return { ok: true, data: { items: [], devices: [] } }
    }
    const view = page()
    const err = await until(() => gate(view, 'error'))
    expect(calls()).toEqual(['/texts?locale=en', '/texts?locale=en'])
    expect(err.textContent).toContain("HermesTube couldn't load its texts from Hermes.")
  })
})
