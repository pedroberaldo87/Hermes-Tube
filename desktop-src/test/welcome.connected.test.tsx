// Subscriptions with zero channels and a browser already connected: the welcome says the browser is connected and
// that no subscription has arrived from it yet (true before the first read too), keeps the other two paths (paste a channel, demo) at hand and
// does not ask to pair again. With no browser online the three paths stay as they were.
import { beforeEach, describe, expect, it } from 'vitest'
import type { FeedPage, StatusResponse, Tab } from '../../shared/api-types'
import { PLUGIN_ID } from '../../shared/ids'
import { setPluginContext } from '../lib/ctx'
import { interpolate } from '../lib/i18n'
import { registerLocales } from './locales'
import enHome from '../locales/en/home.json'
import ptHome from '../locales/pt-BR/home.json'
import { HomeView } from '../pages/home'
import { flush, render } from './render'
import { createMockCtx, sdkMock } from './sdk-mock'

type Tree = { [k: string]: Tree | string }

function pick(tree: Tree, key: string): string {
  let node: Tree | string = tree
  for (const part of key.split('.')) node = (node as Tree)[part]
  if (typeof node !== 'string') throw new Error(`no text for key: ${key}`)
  return node
}
const en = (key: string, vars?: Record<string, string | number>) => interpolate(pick(enHome as unknown as Tree, key), vars)

const TABS: Tab[] = []
const EMPTY: FeedPage = { items: [], next_cursor: null, counts: { total: 0, new: 0 } }

function status(over: Partial<StatusResponse> = {}): StatusResponse {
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
    channels_total: 0,
    subscribed_total: 0,
    ...over
  }
}

let current: StatusResponse

beforeEach(() => {
  const h = createMockCtx(PLUGIN_ID)
  setPluginContext(h.ctx)
  registerLocales(h.ctx)
  current = status()
  sdkMock.restHandler = (rawPath, opts) => {
    const path = rawPath.split('?')[0]
    const method = String(opts?.method ?? 'GET')
    if (method === 'GET' && path === '/tabs') return Promise.resolve({ ok: true, data: { items: TABS } })
    if (method === 'GET' && path === '/status') return Promise.resolve({ ok: true, data: current })
    if (method === 'GET' && path === '/feed') return Promise.resolve({ ok: true, data: EMPTY })
    if (method === 'GET' && path === '/devices') return Promise.resolve({ ok: true, data: { items: [] } })
    return Promise.resolve({ ok: false, error: { code: 'not_found', message: `no route ${method} ${path}` } })
  }
})

const cards = (root: ParentNode) => [...root.querySelectorAll<HTMLElement>('[data-part="path-card"]')]
const buttons = (root: ParentNode) => [...root.querySelectorAll('button')].map((b) => (b.textContent ?? '').trim())

describe('welcome with a browser already connected and zero channels', () => {
  it('says the browser is connected and that no subscription has arrived yet; no pairing button', async () => {
    current = status({ devices_online: 1 })
    const view = render(<HomeView />)
    await flush(15)
    const text = view.text()
    expect(text).toContain(en('welcome.connected_title'))
    expect(text).toContain(en('welcome.connected_desc'))
    expect(text).toContain(en('welcome.connected_lead'))
    // the pairing card is gone: no "Pair now", no "Connect the browser extension"
    expect(buttons(view.container)).not.toContain(en('welcome.pair_action'))
    expect(text).not.toContain(en('welcome.pair_title'))
    // the other two paths stay at hand
    expect(buttons(view.container)).toContain(en('welcome.link_action'))
    expect(buttons(view.container)).toContain(en('welcome.demo_action'))
    const connected = view.container.querySelector('[data-part="path-card"][data-state="connected"]')
    expect(connected).not.toBeNull()
    expect(connected?.querySelector('button')).toBeNull()
    expect(cards(view.container)).toHaveLength(3)
  })

  it('no browser online: the three paths as before, pairing first', async () => {
    current = status({ devices_online: 0 })
    const view = render(<HomeView />)
    await flush(15)
    expect(buttons(view.container)).toContain(en('welcome.pair_action'))
    expect(view.text()).not.toContain(en('welcome.connected_title'))
    expect(view.container.querySelector('[data-state="connected"]')).toBeNull()
  })

  it('the card can show before the first read arrives: the texts never say the account has no subscriptions', () => {
    const texts = (tree: Tree) => ['welcome.connected_lead', 'welcome.connected_desc'].map((k) => pick(tree, k)).join(' ')
    const enText = texts(enHome as unknown as Tree)
    const ptText = texts(ptHome as unknown as Tree)
    // no verdict about the YouTube account
    expect(enText).not.toMatch(/were found|came in\.|account (has|have) no/i)
    expect(ptText).not.toMatch(/foi encontrada|nenhuma inscrição chegou\.|conta não tem/i)
    // what is true in both moments: nothing arrived yet; wait for the read, paste a channel or load the demo
    expect(enText).toMatch(/\byet\b/)
    expect(ptText).toMatch(/\bainda\b/i)
    expect(enText).toMatch(/\bread\b/)
    expect(ptText).toMatch(/\bleitura\b/)
    expect(enText.toLowerCase()).toContain('paste a channel')
    expect(ptText.toLowerCase()).toMatch(/col(e|ar) um canal/)
    expect(enText.toLowerCase()).toContain('demo')
    expect(ptText.toLowerCase()).toContain('demonstração')
    for (const t of [enText, ptText]) expect(t).not.toMatch(/[\u2014\u2013]/)
  })

  it('new texts exist in both languages', () => {
    for (const key of ['welcome.connected_title', 'welcome.connected_desc', 'welcome.connected_lead']) {
      expect(pick(enHome as unknown as Tree, key)).toBeTruthy()
      expect(pick(ptHome as unknown as Tree, key)).toBeTruthy()
      expect(pick(ptHome as unknown as Tree, key)).not.toBe(pick(enHome as unknown as Tree, key))
    }
  })
})
