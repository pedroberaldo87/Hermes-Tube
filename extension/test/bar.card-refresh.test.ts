// The "this channel" card stays true to Hermes without a page reload.
//  - When the library changes (a new state reaches the tab: the same signal that redraws the folders and counters),
//    the card reads its channel again: a channel removed in Hermes goes back to "Follow in HermesTube", a channel
//    followed in Hermes shows its star and folder. Quietly: the card stays on screen while it asks.
//  - A write of the card still in flight is never overwritten by such a read (the bar keeps what the person did).
//  - No card on the page (home): nothing is asked. A tab in the background reads when it comes back to the front.
//  - A first read refused as `unauthorized` (the service worker may have just started, after the extension was
//    reloaded) is tried once more before the card asks to pair again; a refusal that stays (device revoked) still
//    shows the pairing message, and nothing loops.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Channel, Envelope, ExtChannelView, ExtState } from '../../shared/api-types'
import { createSidebarModule } from '../src/content/sidebar/index'
import type { ContentContext, ContentStateListener } from '../src/lib/content'
import { catalog, setLanguage, t } from '../src/lib/i18n'
import { BROWSER_PREFS_DEFAULTS } from '../src/lib/bar'
import { EXT_CHANNEL_UNKNOWN, EXT_CHANNEL_VIEW_EXAMPLE, EXT_STATE_EXAMPLE } from './contract-examples'
import { chromeFake } from './setup-chrome'

const UC = 'UCBJycsmduvYEL83R_U4JriQ'
const RETRY_MS = 20

const FOLDERS: ExtState['folders'] = [
  { folder_id: 'f_tech', name: 'Tech', count: 6, parent_id: null, favorite: true, sort: 0 },
  { folder_id: 'f_ai', name: 'AI', count: 4, parent_id: 'f_tech', favorite: false, sort: 0 }
]
const state = (over: Partial<ExtState> = {}): ExtState => ({
  ...EXT_STATE_EXAMPLE,
  language: 'en',
  folders: FOLDERS,
  prefs: { ...BROWSER_PREFS_DEFAULTS, bar_position: 'right', updated_at: 1 },
  ...over
})

const channel = (over: Partial<Channel> = {}): Channel => ({ ...EXT_CHANNEL_VIEW_EXAMPLE.channel!, id: UC, title: 'Marques Brownlee', folder_id: 'f_ai', favorite: false, relation: 'followed', ...over })
const known = (over: Partial<Channel> = {}): ExtChannelView => ({ ...EXT_CHANNEL_VIEW_EXAMPLE, known: true, channel: channel(over) })
const okEnv = <T>(data: T): Envelope<T> => ({ ok: true, data }) as Envelope<T>
const refused = (): Envelope<never> => ({ ok: false, error: { code: 'unauthorized', message: 'not paired', reason: 'server_unverified' } })

type Handler = (payload: unknown) => Envelope<unknown> | Promise<Envelope<unknown>>

interface World {
  sent: Array<[string, unknown]>
  roots: Record<string, ShadowRoot>
  mod: ReturnType<typeof createSidebarModule>
  /** a new state reaches the tab (what lib/content.ts does on `storage.onChanged` of the state cache) */
  newState(s?: ExtState): void
  set(type: string, h: Handler): void
}

const settle = async () => {
  for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0))
  await chromeFake().flush()
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

let live: World[] = []

async function go(href: string, handlers: Record<string, Handler> = {}): Promise<World> {
  await chrome.storage.local.set({ bar_ui: { collapsed: false, dock_open: true } })
  const listeners = new Set<ContentStateListener>()
  const sent: Array<[string, unknown]> = []
  const roots: Record<string, ShadowRoot> = {}
  const all: Record<string, Handler> = {
    'conn.status': () => okEnv({ state: 'connected', port: 47615, device_id: 'dev_1', last_ok_at: null, error: null }),
    'feed.get': () => okEnv({ items: [], next_cursor: null, counts: { total: 0, new: 0 } }),
    'channel.get': () => okEnv(known()),
    'channel.update': (p) => okEnv({ channel: channel(p as Partial<Channel>), change_id: 57 }),
    ...handlers
  }
  const ctx: ContentContext = {
    url: new URL(href),
    state: state(),
    send: (async (type: string, payload: unknown) => {
      sent.push([type, payload])
      const h = all[type]
      return h ? h(payload) : okEnv(null)
    }) as ContentContext['send'],
    t,
    onState(cb) {
      listeners.add(cb)
      return () => listeners.delete(cb)
    }
  }
  const mod = createSidebarModule({ inspect: (kind, root) => (roots[kind] = root), url: () => new URL(href), trusted: () => true, cardRetryMs: RETRY_MS })
  const w: World = {
    sent,
    roots,
    mod,
    newState(s = state()) {
      for (const cb of listeners) cb(s)
    },
    set(type, h) {
      all[type] = h
    }
  }
  live.push(w)
  await mod.start(ctx)
  await settle()
  await wait(RETRY_MS * 3)
  await settle()
  return w
}

const part = (w: World, name: string) => w.roots.dock?.querySelector<HTMLElement>(`[data-part="${name}"]`) ?? null
const cardText = (w: World) => part(w, 'card')?.textContent ?? ''
const reads = (w: World) => w.sent.filter(([type]) => type === 'channel.get').length

beforeEach(() => setLanguage('en'))
afterEach(() => {
  for (const w of live) w.mod.stop()
  live = []
  document.body.innerHTML = ''
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
})

describe('the card follows the library without a page reload', () => {
  it('a channel removed in Hermes: on the next state the card offers "Follow in HermesTube" again', async () => {
    const w = await go(`https://www.youtube.com/channel/${UC}`)
    expect(part(w, 'card-star')).not.toBeNull()
    expect(part(w, 'follow')).toBeNull()
    expect(reads(w)).toBe(1)

    w.set('channel.get', () => okEnv(EXT_CHANNEL_UNKNOWN))
    w.newState(state({ new_total: EXT_STATE_EXAMPLE.new_total - 1 }))
    await settle()

    expect(reads(w)).toBe(2)
    expect(part(w, 'follow')).not.toBeNull()
    expect(part(w, 'card-star')).toBeNull()
    expect(part(w, 'card-folder')).toBeNull()
  })

  it('also when nothing the bar counts changed (a channel without new videos leaves no trace in the counters)', async () => {
    const w = await go(`https://www.youtube.com/channel/${UC}`)
    w.set('channel.get', () => okEnv(EXT_CHANNEL_UNKNOWN))
    w.newState(state())
    await settle()
    expect(part(w, 'follow')).not.toBeNull()
  })

  it('a channel followed (or moved) in Hermes shows its star and folder', async () => {
    const w = await go(`https://www.youtube.com/channel/${UC}`, { 'channel.get': () => okEnv(EXT_CHANNEL_UNKNOWN) })
    expect(part(w, 'follow')).not.toBeNull()
    w.set('channel.get', () => okEnv(known({ folder_id: 'f_tech', favorite: true })))
    w.newState()
    await settle()
    expect(part(w, 'card-star')!.getAttribute('aria-pressed')).toBe('true')
    expect((part(w, 'card-folder') as HTMLSelectElement).value).toBe('f_tech')
  })

  it('the card stays on screen while it reads again (no flash of an empty card)', async () => {
    let answer!: (e: Envelope<unknown>) => void
    const w = await go(`https://www.youtube.com/channel/${UC}`)
    w.set('channel.get', () => new Promise((r) => (answer = r)))
    w.newState()
    await settle()
    expect(part(w, 'card-star')).not.toBeNull()
    answer(okEnv(EXT_CHANNEL_UNKNOWN))
    await settle()
    expect(part(w, 'follow')).not.toBeNull()
  })

  it('a write of the card in flight is not overwritten by a read that comes back meanwhile', async () => {
    let write!: (e: Envelope<unknown>) => void
    const w = await go(`https://www.youtube.com/channel/${UC}`, { 'channel.update': () => new Promise((r) => (write = r)) })
    part(w, 'card-star')!.click()
    await settle()
    expect(part(w, 'card-star')!.getAttribute('aria-pressed')).toBe('true')
    // a state arrives while the write is in flight; the server still says "not a favorite" (the write did not land yet)
    w.newState()
    await settle()
    expect(part(w, 'card-star')!.getAttribute('aria-pressed')).toBe('true')
    expect(reads(w)).toBe(1) // nothing was asked while the write was in flight
    // the write lands: from now on the server has it, and the card reads again (the state came meanwhile)
    w.set('channel.get', () => okEnv(known({ favorite: true })))
    write(okEnv({ channel: channel({ favorite: true }), change_id: 90 }))
    await settle()
    expect(reads(w)).toBe(2)
    expect(part(w, 'card-star')!.getAttribute('aria-pressed')).toBe('true')
    w.newState()
    await settle()
    expect(part(w, 'card-star')!.getAttribute('aria-pressed')).toBe('true')
  })

  it('a read sent before a write and answered after it is dropped (it predates the write)', async () => {
    let read!: (e: Envelope<unknown>) => void
    const w = await go(`https://www.youtube.com/channel/${UC}`)
    w.set('channel.get', () => new Promise((r) => (read = r)))
    w.newState()
    await settle()
    part(w, 'card-star')!.click()
    await settle()
    expect(part(w, 'card-star')!.getAttribute('aria-pressed')).toBe('true')
    read(okEnv(known({ favorite: false })))
    await settle()
    expect(part(w, 'card-star')!.getAttribute('aria-pressed')).toBe('true')
  })

  it('no card on the page (home): a new state asks nothing', async () => {
    const w = await go('https://www.youtube.com/')
    w.newState()
    await settle()
    expect(reads(w)).toBe(0)
  })

  it('a tab in the background waits: it reads when it comes back to the front', async () => {
    const w = await go(`https://www.youtube.com/channel/${UC}`)
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })
    w.set('channel.get', () => okEnv(EXT_CHANNEL_UNKNOWN))
    w.newState()
    w.newState()
    await settle()
    expect(reads(w)).toBe(1)
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
    document.dispatchEvent(new Event('visibilitychange'))
    await settle()
    expect(reads(w)).toBe(2)
    expect(part(w, 'follow')).not.toBeNull()
  })
})

describe('the card after a refusal (service worker just started)', () => {
  it('a first read refused as unauthorized is tried once more; the card then shows the channel', async () => {
    let n = 0
    const w = await go(`https://www.youtube.com/channel/${UC}`, { 'channel.get': () => (++n === 1 ? refused() : okEnv(known())) })
    expect(reads(w)).toBe(2)
    expect(part(w, 'card-star')).not.toBeNull()
    expect(cardText(w)).not.toContain(catalog('en', 'sidebar').card_unauthorized)
  })

  it('a refusal that stays (device revoked) shows the pairing message after the one retry, and stops there', async () => {
    const w = await go(`https://www.youtube.com/channel/${UC}`, { 'channel.get': () => refused() })
    expect(reads(w)).toBe(2)
    expect(cardText(w)).toContain(catalog('en', 'sidebar').card_unauthorized)
    await wait(RETRY_MS * 5)
    await settle()
    expect(reads(w)).toBe(2)
  })

  it('a card left with an error reads again on the next state and recovers', async () => {
    const w = await go(`https://www.youtube.com/channel/${UC}`, { 'channel.get': () => refused() })
    expect(cardText(w)).toContain(catalog('en', 'sidebar').card_unauthorized)
    w.set('channel.get', () => okEnv(known()))
    w.newState()
    await settle()
    expect(part(w, 'card-star')).not.toBeNull()
    expect(cardText(w)).not.toContain(catalog('en', 'sidebar').card_unauthorized)
  })

  it('other errors are not retried (Hermes closed shows its own sentence at once)', async () => {
    const w = await go(`https://www.youtube.com/channel/${UC}`, { 'channel.get': () => ({ ok: false, error: { code: 'ext_endpoint_down', message: 'down' } }) })
    expect(reads(w)).toBe(1)
    expect(cardText(w)).toContain(catalog('en', 'sidebar').card_offline)
  })
})
