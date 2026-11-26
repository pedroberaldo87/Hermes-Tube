// How the bar's writes behave when several are in flight, when the page changes under them, and how the notice
// that follows them behaves.
//  - Two writes on the same item: a failure reverses only its own field, and only while the bar still shows what it
//    wrote; an older answer never lands over a newer write (card star, card folder, folder star, folder order).
//  - An answer that comes back after a navigation leaves the new card alone but still shows its notice (with Undo
//    when there is one) and updates the library the bar keeps.
//  - A folder created from the card and then undone leaves the picker.
//  - Enter and Escape while a text is being composed (IME) neither create nor cancel the folder; synthetic keys and
//    clicks with the default gate write nothing.
//  - The notice never moves the card or the rows; it lives in a fixed live region; it stays while the pointer or the
//    focus is on it; after Undo the focus goes back to the control the change came from.
//  - Undo is offered only with a `change_id`; each refusal says why in one sentence.
//  - "Watch later" and the playlist items are plain buttons (no pressed state); a second click does not send again.
//  - A drag carries no channel or folder id.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Channel, Envelope, ExtChannelView, ExtLibrary, ExtState } from '../../shared/api-types'
import { BAR_ACTIONS, isTrustedEvent } from '../src/content/sidebar/actions'
import { createSidebarModule } from '../src/content/sidebar/index'
import { DOCK_CSS, SECTION_CSS } from '../src/content/sidebar/styles'
import type { ContentContext, ContentStateListener } from '../src/lib/content'
import { catalog, setLanguage, t } from '../src/lib/i18n'
import { BROWSER_PREFS_DEFAULTS } from '../src/lib/bar'
import { EXT_CHANNEL_UNKNOWN, EXT_CHANNEL_VIEW_EXAMPLE, EXT_FOLLOW_EXAMPLE, EXT_LIBRARY_EXAMPLE, EXT_PLAYLISTS_EXAMPLE, EXT_STATE_EXAMPLE } from './contract-examples'
import { chromeFake } from './setup-chrome'

const UC = 'UCBJycsmduvYEL83R_U4JriQ'
const UC2 = 'UCsBjURrPoezykLs9EqgamOA'
const VIDEO = 'dQw4w9WgXcQ'

const FOLDERS: ExtState['folders'] = [
  { folder_id: 'f_tech', name: 'Tech', count: 6, parent_id: null, favorite: true, sort: 0 },
  { folder_id: 'f_ai', name: 'AI', count: 4, parent_id: 'f_tech', favorite: false, sort: 0 },
  { folder_id: 'f_music', name: 'Music', count: 3, parent_id: null, favorite: false, sort: 1 },
  { folder_id: 'f_news', name: 'News', count: 2, parent_id: null, favorite: false, sort: 2 }
]

const LIBRARY: ExtLibrary = {
  ...EXT_LIBRARY_EXAMPLE,
  folders: FOLDERS,
  channels: [
    { ...EXT_LIBRARY_EXAMPLE.channels[0], id: UC, title: 'Marques Brownlee', folder_id: 'f_ai', favorite: false },
    { ...EXT_LIBRARY_EXAMPLE.channels[0], id: UC2, title: 'Fireship', folder_id: null, favorite: true, handle: '@fireship' }
  ]
}

const state = (position: 'left' | 'right'): ExtState => ({ ...EXT_STATE_EXAMPLE, language: 'en', folders: FOLDERS, prefs: { ...BROWSER_PREFS_DEFAULTS, bar_position: position, updated_at: 1 } })

const channel = (over: Partial<Channel> = {}): Channel => ({ ...EXT_CHANNEL_VIEW_EXAMPLE.channel!, id: UC, title: 'Marques Brownlee', folder_id: 'f_ai', favorite: false, relation: 'subscribed', ...over })
const known = (over: Partial<Channel> = {}): ExtChannelView => ({ ...EXT_CHANNEL_VIEW_EXAMPLE, channel: channel(over) })

type Handler = (payload: unknown) => Envelope<unknown> | Promise<Envelope<unknown>>
const okEnv = <T>(data: T): Envelope<T> => ({ ok: true, data }) as Envelope<T>
const down = (): Envelope<never> => ({ ok: false, error: { code: 'ext_endpoint_down', message: 'Open Hermes to reconnect' } })

/** Answers that the test hands out one by one, in the order it chooses. */
function deferred() {
  const waiting: Array<{ payload: unknown; answer: (e: Envelope<unknown>) => void }> = []
  const handler: Handler = (payload) => new Promise((r) => waiting.push({ payload, answer: r }))
  return { handler, waiting }
}

interface World {
  sent: Array<[string, unknown]>
  roots: Record<string, ShadowRoot>
  mod: ReturnType<typeof createSidebarModule>
  ctx: ContentContext
  setUrl(href: string): void
  position: 'left' | 'right'
}

interface Opts {
  trusted?: boolean | ((e: Event) => boolean)
  noticeMs?: number
  page?: string
  position?: 'left' | 'right'
}

function world(href: string, handlers: Record<string, Handler>, opts: Opts): World {
  const listeners = new Set<ContentStateListener>()
  const sent: Array<[string, unknown]> = []
  const roots: Record<string, ShadowRoot> = {}
  let url = new URL(href)
  const position = opts.position ?? 'right'
  const all: Record<string, Handler> = {
    'conn.status': () => okEnv({ state: 'connected', port: 47615, device_id: 'dev_1', last_ok_at: null, error: null }),
    'feed.get': () => okEnv({ items: [], next_cursor: null, counts: { total: 0, new: 0 } }),
    'library.get': () => okEnv(LIBRARY),
    'channel.get': () => okEnv(known()),
    'channel.update': (p) => okEnv({ channel: channel(p as Partial<Channel>), change_id: 57 }),
    'channel.follow': () => okEnv(EXT_FOLLOW_EXAMPLE),
    'folder.create': (p) => okEnv({ folder: { id: 'f_new', name: (p as { name: string }).name, parent_id: null, color: null, sort: 3, favorite: false }, change_id: 59 }),
    'folder.update': (p) => okEnv({ folder: { id: (p as { folder_id: string }).folder_id, name: 'x', parent_id: null, color: null, sort: 0, favorite: (p as { favorite: boolean }).favorite }, change_id: 60 }),
    'folders.reorder': () => okEnv({ count: 3, change_id: 61 }),
    'change.undo': () => okEnv({ undone: [] }),
    'playlists.get': () => okEnv({ ...EXT_PLAYLISTS_EXAMPLE, member_of: [] }),
    'playlist.add': () => okEnv({ playlist: EXT_PLAYLISTS_EXAMPLE.items[0], changed: 1 }),
    'videos.state': () => okEnv({ changed: 1 }),
    ...handlers
  }
  const ctx: ContentContext = {
    url,
    state: state(position),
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
  const trusted = typeof opts.trusted === 'function' ? opts.trusted : opts.trusted === false ? undefined : () => true
  const mod = createSidebarModule({ inspect: (kind, root) => (roots[kind] = root), url: () => url, trusted, noticeMs: opts.noticeMs })
  return {
    sent,
    roots,
    mod,
    ctx,
    position,
    setUrl(h) {
      url = new URL(h)
    }
  }
}

const settle = async () => {
  for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0))
  await chromeFake().flush()
}

const GUIDE =
  '<ytd-app guide-persistent-and-visible=""><tp-yt-app-drawer id="guide" opened="" persistent=""><div id="contentContainer"><ytd-guide-renderer><div id="sections"><ytd-guide-section-renderer><div id="items"><ytd-guide-entry-renderer><a id="endpoint" href="/" title="Home"></a></ytd-guide-entry-renderer></div></ytd-guide-section-renderer><ytd-guide-section-renderer><div id="items"><ytd-guide-entry-renderer><a id="endpoint" href="/feed/channels" title="Subscriptions"></a></ytd-guide-entry-renderer></div></ytd-guide-section-renderer></div></ytd-guide-renderer></div></tp-yt-app-drawer></ytd-app>'

let live: World[] = []
async function go(href: string, handlers: Record<string, Handler> = {}, opts: Opts = {}): Promise<World> {
  document.body.innerHTML = (opts.position === 'left' ? GUIDE : '') + (opts.page ?? '')
  await chrome.storage.local.set({ bar_ui: { collapsed: false, dock_open: true } })
  const w = world(href, handlers, opts)
  live.push(w)
  await w.mod.start(w.ctx)
  await settle()
  const handle = w.roots.dock?.querySelector<HTMLElement>('[data-part="handle"]')
  if (handle) {
    handle.click()
    await settle()
  }
  return w
}

const root = (w: World) => (w.position === 'left' ? w.roots.section : w.roots.dock)
const q = <T extends Element = HTMLElement>(w: World, sel: string) => root(w).querySelector<T & HTMLElement>(sel)
const part = (w: World, name: string) => q(w, `[data-part="${name}"]`)
const writes = (w: World) => w.sent.filter(([type]) => (BAR_ACTIONS as readonly string[]).includes(type))
const noticeText = (w: World) => part(w, 'notice-text')?.textContent ?? ''
const starPressed = (w: World) => part(w, 'card-star')!.getAttribute('aria-pressed')
const row = (w: World, key: string) => [...root(w).querySelectorAll<HTMLElement>('[data-edit]')].find((el) => el.getAttribute('data-edit') === key) ?? null
const act = (w: World, key: string, name: string) => row(w, key)?.querySelector<HTMLElement>(`:scope > .edit-row [data-act="${name}"]`) ?? null
const rootOrder = (w: World) => [...root(w).querySelectorAll('.edit-tree > [data-edit^="f:"]')].map((el) => el.getAttribute('data-edit')!.slice(2))
const key = (el: HTMLElement, k: string, init: KeyboardEventInit & { keyCode?: number } = {}) => {
  const { keyCode, ...rest } = init
  const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...rest })
  // jsdom takes no `keyCode` in the init: 229 is what a browser reports for a key that goes to the composition
  if (keyCode !== undefined) Object.defineProperty(e, 'keyCode', { value: keyCode })
  el.dispatchEvent(e)
}
const pick = (select: HTMLSelectElement, value: string) => {
  select.value = value
  select.dispatchEvent(new Event('change', { bubbles: true }))
}
const watchPage = (videoId: string, ownerHref: string) =>
  `<ytd-app><ytd-watch-flexy video-id="${videoId}"><div id="owner"><ytd-video-owner-renderer><a href="${ownerHref}">Owner</a></ytd-video-owner-renderer></div></ytd-watch-flexy></ytd-app>`

async function editOn(w: World): Promise<void> {
  part(w, 'edit')!.click()
  await settle()
}

async function navigateTo(w: World, href: string): Promise<void> {
  w.setUrl(href)
  document.dispatchEvent(new Event('yt-navigate-finish'))
  await settle()
}

beforeEach(() => setLanguage('en'))
afterEach(() => {
  for (const w of live) w.mod.stop()
  live = []
  document.body.innerHTML = ''
})

// ------------------------------------------------------------------ two writes in flight on the same item

describe('two writes in flight on the same item', () => {
  it('card star: both fail, the star ends where Hermes has it', async () => {
    const d = deferred()
    const w = await go(`https://www.youtube.com/channel/${UC}`, { 'channel.update': d.handler })
    part(w, 'card-star')!.click()
    await settle()
    part(w, 'card-star')!.click()
    await settle()
    expect(starPressed(w)).toBe('false')
    expect(d.waiting.map((x) => x.payload)).toEqual([{ channel_id: UC, favorite: true }, { channel_id: UC, favorite: false }])
    d.waiting[0].answer(down())
    await settle()
    expect(starPressed(w)).toBe('false')
    d.waiting[1].answer(down())
    await settle()
    expect(starPressed(w)).toBe('false')
  })

  it('card star: an older success does not land over the newer click, a later failure goes back to what Hermes said', async () => {
    const d = deferred()
    const w = await go(`https://www.youtube.com/channel/${UC}`, { 'channel.update': d.handler })
    part(w, 'card-star')!.click()
    await settle()
    part(w, 'card-star')!.click()
    await settle()
    d.waiting[0].answer(okEnv({ channel: channel({ favorite: true }), change_id: 70 }))
    await settle()
    expect(starPressed(w)).toBe('false') // the newer click still shows
    d.waiting[1].answer(down())
    await settle()
    expect(starPressed(w)).toBe('true') // Hermes has the first one
  })

  it('card star: the first fails while the second is pending; the second wins', async () => {
    const d = deferred()
    const w = await go(`https://www.youtube.com/channel/${UC}`, { 'channel.update': d.handler })
    part(w, 'card-star')!.click()
    await settle()
    part(w, 'card-star')!.click()
    await settle()
    part(w, 'card-star')!.click()
    await settle()
    expect(starPressed(w)).toBe('true')
    d.waiting[0].answer(down())
    await settle()
    expect(starPressed(w)).toBe('true')
    d.waiting[2].answer(okEnv({ channel: channel({ favorite: true }), change_id: 72 }))
    await settle()
    d.waiting[1].answer(down())
    await settle()
    expect(starPressed(w)).toBe('true')
  })

  it('card folder: a failed move does not undo a newer one; when both fail, the folder is back', async () => {
    const d = deferred()
    const w = await go(`https://www.youtube.com/channel/${UC}`, { 'channel.update': d.handler })
    pick(part(w, 'card-folder') as HTMLSelectElement, 'f_music')
    await settle()
    pick(part(w, 'card-folder') as HTMLSelectElement, 'f_news')
    await settle()
    d.waiting[0].answer(down())
    await settle()
    expect((part(w, 'card-folder') as HTMLSelectElement).value).toBe('f_news')
    d.waiting[1].answer(down())
    await settle()
    expect((part(w, 'card-folder') as HTMLSelectElement).value).toBe('f_ai')
  })

  it('a failed star leaves the folder alone (only its own field goes back)', async () => {
    const star = deferred()
    const w = await go(`https://www.youtube.com/channel/${UC}`, {
      'channel.update': (p) => ('favorite' in (p as object) ? star.handler(p) : okEnv({ channel: channel({ folder_id: 'f_music' }), change_id: 73 }))
    })
    part(w, 'card-star')!.click()
    await settle()
    pick(part(w, 'card-folder') as HTMLSelectElement, 'f_music')
    await settle()
    star.waiting[0].answer(down())
    await settle()
    expect(starPressed(w)).toBe('false')
    expect((part(w, 'card-folder') as HTMLSelectElement).value).toBe('f_music')
  })

  it('folder order: two Alt+Arrow moves, both fail: the order is back', async () => {
    const d = deferred()
    const w = await go('https://www.youtube.com/', { 'folders.reorder': d.handler })
    await editOn(w)
    key(act(w, 'f:f_tech', 'star')!, 'ArrowDown', { altKey: true })
    await settle()
    key(act(w, 'f:f_tech', 'star')!, 'ArrowDown', { altKey: true })
    await settle()
    expect(rootOrder(w)).toEqual(['f_music', 'f_news', 'f_tech'])
    d.waiting[0].answer(down())
    await settle()
    expect(rootOrder(w)).toEqual(['f_music', 'f_news', 'f_tech'])
    d.waiting[1].answer(down())
    await settle()
    expect(rootOrder(w)).toEqual(['f_tech', 'f_music', 'f_news'])
  })

  it('folder order: the first succeeds and the second fails: the order Hermes has', async () => {
    const d = deferred()
    const w = await go('https://www.youtube.com/', { 'folders.reorder': d.handler })
    await editOn(w)
    key(act(w, 'f:f_tech', 'star')!, 'ArrowDown', { altKey: true })
    await settle()
    key(act(w, 'f:f_tech', 'star')!, 'ArrowDown', { altKey: true })
    await settle()
    d.waiting[0].answer(okEnv({ count: 3, change_id: 61 }))
    await settle()
    expect(rootOrder(w)).toEqual(['f_music', 'f_news', 'f_tech'])
    d.waiting[1].answer(down())
    await settle()
    expect(rootOrder(w)).toEqual(['f_music', 'f_tech', 'f_news'])
  })

  it('folder star: two clicks, both fail: the star is back', async () => {
    const d = deferred()
    const w = await go('https://www.youtube.com/', { 'folder.update': d.handler })
    await editOn(w)
    act(w, 'f:f_music', 'star')!.click()
    await settle()
    act(w, 'f:f_music', 'star')!.click()
    await settle()
    d.waiting[0].answer(down())
    await settle()
    expect(act(w, 'f:f_music', 'star')!.getAttribute('aria-pressed')).toBe('false')
    d.waiting[1].answer(down())
    await settle()
    expect(act(w, 'f:f_music', 'star')!.getAttribute('aria-pressed')).toBe('false')
  })

  it('channel star in edit mode: an older success does not land over the newer click', async () => {
    const d = deferred()
    const w = await go('https://www.youtube.com/', { 'channel.update': d.handler })
    await editOn(w)
    act(w, 'none', 'open')!.click()
    await settle()
    act(w, `c:${UC2}`, 'star')!.click()
    await settle()
    act(w, `c:${UC2}`, 'star')!.click()
    await settle()
    d.waiting[0].answer(okEnv({ channel: { ...LIBRARY.channels[1], favorite: false }, change_id: 74 }))
    await settle()
    expect(act(w, `c:${UC2}`, 'star')!.getAttribute('aria-pressed')).toBe('true')
    d.waiting[1].answer(okEnv({ channel: { ...LIBRARY.channels[1], favorite: true }, change_id: 75 }))
    await settle()
    expect(act(w, `c:${UC2}`, 'star')!.getAttribute('aria-pressed')).toBe('true')
  })
})

// ------------------------------------------------------------------ an answer after a navigation

describe('an answer that comes back after a navigation', () => {
  it('follow: the new card is left alone, the notice still shows with Undo, and the library knows the channel', async () => {
    const follow = deferred()
    const w = await go(`https://www.youtube.com/channel/${UC2}`, {
      'channel.get': (p) => okEnv((p as { id: string }).id === UC2 ? EXT_CHANNEL_UNKNOWN : known()),
      'channel.follow': follow.handler
    })
    part(w, 'follow')!.click()
    await settle()
    await navigateTo(w, `https://www.youtube.com/channel/${UC}`)
    expect(part(w, 'card-title')!.textContent).toBe('Marques Brownlee')
    follow.waiting[0].answer(okEnv(EXT_FOLLOW_EXAMPLE))
    await settle()
    expect(part(w, 'card-title')!.textContent).toBe('Marques Brownlee')
    expect(noticeText(w)).toContain('Fireship')
    part(w, 'notice-undo')!.click()
    await settle()
    expect(w.sent).toContainEqual(['change.undo', { change_id: 58 }])
  })

  it('follow that fails after a navigation: the notice says so', async () => {
    const follow = deferred()
    const w = await go(`https://www.youtube.com/channel/${UC2}`, { 'channel.get': () => okEnv(EXT_CHANNEL_UNKNOWN), 'channel.follow': follow.handler })
    part(w, 'follow')!.click()
    await settle()
    await navigateTo(w, 'https://www.youtube.com/feed/subscriptions')
    follow.waiting[0].answer(down())
    await settle()
    expect(noticeText(w)).toBe(t('sidebar', 'err_offline'))
  })

  it('a folder created just before leaving: notice with Undo, and the folder is in the picker of the next card', async () => {
    const create = deferred()
    const w = await go(`https://www.youtube.com/channel/${UC}`, { 'folder.create': create.handler })
    pick(part(w, 'card-folder') as HTMLSelectElement, '__new')
    await settle()
    const input = part(w, 'new-folder-name') as HTMLInputElement
    input.value = 'Gadgets'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    part(w, 'new-folder-create')!.click()
    await settle()
    await navigateTo(w, `https://www.youtube.com/channel/${UC2}`)
    create.waiting[0].answer(okEnv({ folder: { id: 'f_new', name: 'Gadgets', parent_id: null, color: null, sort: 3, favorite: false }, change_id: 59 }))
    await settle()
    expect(noticeText(w)).toContain('Gadgets')
    expect(part(w, 'notice-undo')).not.toBeNull()
    expect([...(part(w, 'card-folder') as HTMLSelectElement).options].map((o) => o.value)).toContain('f_new')
    expect(part(w, 'new-folder-name')).toBeNull()
  })

  it('Watch later answered after leaving the video: the notice still shows', async () => {
    const later = deferred()
    const w = await go(`https://www.youtube.com/watch?v=${VIDEO}`, { 'videos.state': later.handler }, { page: watchPage(VIDEO, `/channel/${UC}`) })
    part(w, 'later')!.click()
    await settle()
    await navigateTo(w, 'https://www.youtube.com/')
    later.waiting[0].answer(okEnv({ changed: 1 }))
    await settle()
    expect(noticeText(w)).toBe(t('sidebar', 'n_later'))
  })

  it('a playlist add answered after leaving the video: the notice still shows', async () => {
    const add = deferred()
    const w = await go(`https://www.youtube.com/watch?v=${VIDEO}`, { 'playlist.add': add.handler }, { page: watchPage(VIDEO, `/channel/${UC}`) })
    part(w, 'playlist')!.click()
    await settle()
    q(w, '[data-playlist="pl_3f9a1c2b7d4e"]')!.click()
    await settle()
    await navigateTo(w, 'https://www.youtube.com/')
    add.waiting[0].answer(okEnv({ playlist: EXT_PLAYLISTS_EXAMPLE.items[0], changed: 1 }))
    await settle()
    expect(noticeText(w)).toContain('Physics')
  })
})

// ------------------------------------------------------------------ a created folder, undone

describe('a folder created from the card and then undone', () => {
  it('leaves the picker', async () => {
    const w = await go(`https://www.youtube.com/channel/${UC}`)
    pick(part(w, 'card-folder') as HTMLSelectElement, '__new')
    await settle()
    const input = part(w, 'new-folder-name') as HTMLInputElement
    input.value = 'Gadgets'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    part(w, 'new-folder-create')!.click()
    await settle()
    expect([...(part(w, 'card-folder') as HTMLSelectElement).options].map((o) => o.value)).toContain('f_new')
    part(w, 'notice-undo')!.click()
    await settle()
    expect(w.sent).toContainEqual(['change.undo', { change_id: 59 }])
    expect([...(part(w, 'card-folder') as HTMLSelectElement).options].map((o) => o.value)).toEqual(['', 'f_tech', 'f_ai', 'f_music', 'f_news', '__new'])
  })
})

// ------------------------------------------------------------------ the new folder field and the keyboard

describe('the new folder field', () => {
  async function openField(w: World): Promise<HTMLInputElement> {
    pick(part(w, 'card-folder') as HTMLSelectElement, '__new')
    await settle()
    const input = part(w, 'new-folder-name') as HTMLInputElement
    input.value = 'に'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    return input
  }

  it('Enter and Escape while a text is being composed neither create nor cancel', async () => {
    const w = await go(`https://www.youtube.com/channel/${UC}`)
    const input = await openField(w)
    key(input, 'Enter', { isComposing: true })
    key(input, 'Enter', { keyCode: 229 })
    key(input, 'Escape', { isComposing: true })
    key(input, 'Escape', { keyCode: 229 })
    await settle()
    expect(writes(w)).toEqual([])
    expect(part(w, 'new-folder-name')).not.toBeNull()
    // once the text is in, Enter creates
    key(part(w, 'new-folder-name')!, 'Enter')
    await settle()
    expect(w.sent).toContainEqual(['folder.create', { name: 'に', channel_id: UC }])
  })

  it('with the default gate, a synthetic Enter or Escape on the field and a synthetic click on Create write nothing', async () => {
    // the folder picker opens the field (a change the test trusts); keys and clicks get the browser's own word
    const w = await go(`https://www.youtube.com/channel/${UC}`, {}, { trusted: (e) => (e.type === 'change' ? true : isTrustedEvent(e)) })
    const input = await openField(w)
    key(input, 'Enter')
    await settle()
    expect(writes(w)).toEqual([])
    part(w, 'new-folder-create')!.click()
    await settle()
    expect(writes(w)).toEqual([])
    key(part(w, 'new-folder-name')!, 'Escape')
    await settle()
    expect(writes(w)).toEqual([])
  })
})

// ------------------------------------------------------------------ the notice: place, live region, timer, focus

const rule = (css: string, selector: string): string => {
  const at = css.indexOf(`\n${selector} {`)
  expect(at, selector).toBeGreaterThanOrEqual(0)
  return css.slice(at, css.indexOf('}', at))
}

describe('the notice', () => {
  for (const position of ['right', 'left'] as const) {
    it(`${position}: the card and the rows keep their place with and without a notice`, async () => {
      const w = await go(`https://www.youtube.com/channel/${UC}`, {}, { position, noticeMs: 60_000 })
      const layout = () => {
        const body = part(w, 'body')!
        return [...body.querySelectorAll<HTMLElement>(':scope > *, [data-part="top-slot"] > *')].map((el) => [el.getAttribute('data-part') ?? el.className, el.getAttribute('data-reserved')])
      }
      const card = part(w, 'card')!
      const tree = q(w, '[role="tree"]')!
      const before = layout()
      const slot = part(w, 'notice-slot')!
      expect(slot).not.toBeNull()
      part(w, 'card-star')!.click()
      await settle()
      expect(noticeText(w)).toContain('Marques Brownlee')
      // same nodes, in the same order, with the same reserved place
      expect(layout()).toEqual(before)
      expect(part(w, 'card')).toBe(card)
      expect(q(w, '[role="tree"]')).toBe(tree)
      expect(part(w, 'notice-slot')).toBe(slot)
      // and the notice floats in a place of a fixed height (it never pushes what is below)
      for (const css of [SECTION_CSS, DOCK_CSS]) {
        expect(rule(css, '.notice-slot')).toMatch(/position: relative/)
        expect(rule(css, '.notice-slot[data-reserved]')).toMatch(/height: \d+px/)
        expect(rule(css, '.notice')).toMatch(/position: absolute/)
      }
    })
  }

  it('the live region is in the bar before any notice, and the notice only changes its text', async () => {
    const w = await go(`https://www.youtube.com/channel/${UC}`, {}, { noticeMs: 60_000 })
    const status = q(w, '[data-part="notice-slot"] [role="status"]')!
    const alert = q(w, '[data-part="notice-slot"] [role="alert"]')!
    expect(status).not.toBeNull()
    expect(alert).not.toBeNull()
    expect(status.textContent).toBe('')
    part(w, 'card-star')!.click()
    await settle()
    expect(q(w, '[data-part="notice-slot"] [role="status"]')).toBe(status)
    expect(status.textContent).toContain('Marques Brownlee')
    expect(alert.textContent).toBe('')
  })

  it('an error goes into the alert region, the same node', async () => {
    const w = await go(`https://www.youtube.com/channel/${UC}`, { 'channel.update': down }, { noticeMs: 60_000 })
    const alert = q(w, '[data-part="notice-slot"] [role="alert"]')!
    part(w, 'card-star')!.click()
    await settle()
    expect(q(w, '[data-part="notice-slot"] [role="alert"]')).toBe(alert)
    expect(alert.textContent).toBe(t('sidebar', 'err_offline'))
  })

  it('stays while the pointer or the focus is on it, and goes away after', async () => {
    const w = await go(`https://www.youtube.com/channel/${UC}`, {}, { noticeMs: 30 })
    // the pointer is on the notice's place before the notice comes: no race with its 30 ms, however slow the machine
    const box = part(w, 'notice')!
    box.dispatchEvent(new Event('pointerenter'))
    part(w, 'card-star')!.click()
    await settle()
    // a fixed wait is fine here: it only gives the timer time to (wrongly) fire
    await new Promise((r) => setTimeout(r, 90))
    await settle()
    expect(noticeText(w)).toContain('Marques Brownlee')
    // the pointer leaves and the focus comes in the same turn (no timer can run in between)
    box.dispatchEvent(new Event('pointerleave'))
    part(w, 'notice-undo')!.focus()
    await new Promise((r) => setTimeout(r, 90))
    await settle()
    expect(noticeText(w)).toContain('Marques Brownlee')
    part(w, 'notice-undo')!.blur()
    await expect.poll(() => noticeText(w), { timeout: 5000 }).toBe('')
  })

  it('after Undo the focus goes back to the control the change came from (card)', async () => {
    const w = await go(`https://www.youtube.com/channel/${UC}`)
    part(w, 'card-star')!.click()
    await settle()
    part(w, 'notice-undo')!.focus()
    part(w, 'notice-undo')!.click()
    expect(root(w).activeElement).toBe(part(w, 'card-star'))
    await settle()
    expect(root(w).activeElement).toBe(part(w, 'card-star'))
  })

  it('after Undo the focus goes back to the control the change came from (edit mode)', async () => {
    const w = await go('https://www.youtube.com/')
    await editOn(w)
    act(w, 'f:f_music', 'star')!.click()
    await settle()
    part(w, 'notice-undo')!.focus()
    part(w, 'notice-undo')!.click()
    await settle()
    expect(root(w).activeElement).toBe(act(w, 'f:f_music', 'star'))
  })
})

// ------------------------------------------------------------------ undo: only with an id, and each refusal says why

describe('undo refusals', () => {
  const refuse = (reason: string) => () => ({ ok: false, error: { code: 'undo_refused', message: 'no', reason } }) as Envelope<never>

  it('changed again since: one sentence that sends to Hermes', async () => {
    const w = await go(`https://www.youtube.com/channel/${UC}`, { 'change.undo': refuse('not_undoable') })
    part(w, 'card-star')!.click()
    await settle()
    part(w, 'notice-undo')!.click()
    await settle()
    expect(noticeText(w)).toBe(t('sidebar', 'undo_not_undoable'))
    expect(part(w, 'notice-undo')).toBeNull()
  })

  it('made in another browser: one sentence that sends to Hermes', async () => {
    const w = await go(`https://www.youtube.com/channel/${UC}`, { 'change.undo': refuse('other_actor') })
    part(w, 'card-star')!.click()
    await settle()
    part(w, 'notice-undo')!.click()
    await settle()
    expect(noticeText(w)).toBe(t('sidebar', 'undo_other_actor'))
  })

  it('any other refusal keeps the general sentence', async () => {
    const w = await go(`https://www.youtube.com/channel/${UC}`, { 'change.undo': refuse('already_undone') })
    part(w, 'card-star')!.click()
    await settle()
    part(w, 'notice-undo')!.click()
    await settle()
    expect(noticeText(w)).toBe(t('sidebar', 'undo_refused'))
  })

  it('following a channel that was a subscription before: no change id, no Undo', async () => {
    for (const change_id of [null, undefined, 0, 'x']) {
      const w = await go(`https://www.youtube.com/channel/${UC2}`, { 'channel.get': () => okEnv(EXT_CHANNEL_UNKNOWN), 'channel.follow': () => okEnv({ ...EXT_FOLLOW_EXAMPLE, change_id }) })
      part(w, 'follow')!.click()
      await settle()
      expect(noticeText(w), String(change_id)).toContain('Fireship')
      expect(part(w, 'notice-undo'), String(change_id)).toBeNull()
      w.mod.stop()
    }
  })

  it('the sentences exist in both languages, with no dash', () => {
    const en = catalog('en', 'sidebar')
    const pt = catalog('pt-BR', 'sidebar')
    for (const k of ['undo_not_undoable', 'undo_other_actor', 'pos_enter_hint', 'playlist_member']) {
      expect(en[k], k).toBeTruthy()
      expect(pt[k], k).toBeTruthy()
      expect(pt[k], k).not.toBe(en[k])
      for (const text of [en[k], pt[k]]) expect(text, k).not.toMatch(/[\u2013\u2014]/)
    }
    expect(Object.keys(pt).sort()).toEqual(Object.keys(en).sort())
  })
})

// ------------------------------------------------------------------ plain buttons

describe('"Watch later" and the playlist items', () => {
  it('have no pressed state; a second click does not send again and says it is already there', async () => {
    const w = await go(`https://www.youtube.com/watch?v=${VIDEO}`, { 'playlists.get': () => okEnv({ ...EXT_PLAYLISTS_EXAMPLE, member_of: ['pl_3f9a1c2b7d4e'] }) }, { page: watchPage(VIDEO, `/channel/${UC}`) })
    expect(part(w, 'later')!.hasAttribute('aria-pressed')).toBe(false)
    part(w, 'later')!.click()
    await settle()
    expect(part(w, 'later')!.hasAttribute('aria-pressed')).toBe(false)
    part(w, 'later')!.click()
    await settle()
    expect(w.sent.filter(([type]) => type === 'videos.state')).toHaveLength(1)
    expect(noticeText(w)).toBe(t('sidebar', 'n_later_already'))
    part(w, 'playlist')!.click()
    await settle()
    const items = [...root(w).querySelectorAll<HTMLElement>('[data-playlist]')]
    expect(items.length).toBeGreaterThan(0)
    for (const item of items) expect(item.hasAttribute('aria-pressed')).toBe(false)
    // the one that already has the video says so in its name
    const member = q(w, '[data-playlist="pl_3f9a1c2b7d4e"]')!
    expect(member.getAttribute('aria-label')).toBe(t('sidebar', 'playlist_member', { name: 'Physics' }))
    member.click()
    await settle()
    expect(w.sent.filter(([type]) => type === 'playlist.add')).toEqual([])
  })
})

// ------------------------------------------------------------------ Watch later and Add to playlist: Undo

describe('"Watch later" and "Add to playlist" offer Undo like the other writes', () => {
  const page = { page: watchPage(VIDEO, `/channel/${UC}`) }
  const PL = 'pl_3f9a1c2b7d4e'
  const added = (change_id?: number | null) => okEnv({ playlist: EXT_PLAYLISTS_EXAMPLE.items[0], changed: 1, ...(change_id === undefined ? {} : { change_id }) })

  it('Watch later: the notice offers Undo with the change id; Undo goes through change.undo and the button sends again', async () => {
    const w = await go(`https://www.youtube.com/watch?v=${VIDEO}`, { 'videos.state': () => okEnv({ changed: 1, change_id: 62 }) }, page)
    part(w, 'later')!.click()
    await settle()
    expect(noticeText(w)).toBe(t('sidebar', 'n_later'))
    part(w, 'notice-undo')!.click()
    await settle()
    expect(w.sent).toContainEqual(['change.undo', { change_id: 62 }])
    expect(noticeText(w)).toBe(t('sidebar', 'n_undone'))
    expect(part(w, 'notice-undo')).toBeNull()
    // the video left Watch later: a new click saves it again (it no longer says "already there")
    part(w, 'later')!.click()
    await settle()
    expect(w.sent.filter(([type]) => type === 'videos.state')).toHaveLength(2)
  })

  it('Watch later on a video already there: no change id, no Undo', async () => {
    const w = await go(`https://www.youtube.com/watch?v=${VIDEO}`, { 'videos.state': () => okEnv({ changed: 0, change_id: null }) }, page)
    part(w, 'later')!.click()
    await settle()
    expect(noticeText(w)).toBe(t('sidebar', 'n_later_already'))
    expect(part(w, 'notice-undo')).toBeNull()
  })

  it('an older Hermes answers without change_id: the notice shows, with no Undo', async () => {
    const w = await go(`https://www.youtube.com/watch?v=${VIDEO}`, { 'videos.state': () => okEnv({ changed: 1 }), 'playlist.add': () => added() }, page)
    part(w, 'later')!.click()
    await settle()
    expect(noticeText(w)).toBe(t('sidebar', 'n_later'))
    expect(part(w, 'notice-undo')).toBeNull()
    part(w, 'playlist')!.click()
    await settle()
    q(w, `[data-playlist="${PL}"]`)!.click()
    await settle()
    expect(noticeText(w)).toContain('Physics')
    expect(part(w, 'notice-undo')).toBeNull()
  })

  it('Add to playlist: Undo takes the change id; afterwards the playlist no longer counts the video', async () => {
    const w = await go(`https://www.youtube.com/watch?v=${VIDEO}`, { 'playlist.add': () => added(63) }, page)
    part(w, 'playlist')!.click()
    await settle()
    q(w, `[data-playlist="${PL}"]`)!.click()
    await settle()
    expect(noticeText(w)).toBe(t('sidebar', 'n_playlist', { name: 'Physics' }))
    part(w, 'notice-undo')!.click()
    await settle()
    expect(w.sent).toContainEqual(['change.undo', { change_id: 63 }])
    expect(noticeText(w)).toBe(t('sidebar', 'n_undone'))
    expect(q(w, `[data-playlist="${PL}"]`)!.getAttribute('aria-label')).not.toBe(t('sidebar', 'playlist_member', { name: 'Physics' }))
    q(w, `[data-playlist="${PL}"]`)!.click()
    await settle()
    expect(w.sent.filter(([type]) => type === 'playlist.add')).toHaveLength(2)
  })

  it('a refused Undo says why and leaves Watch later as it was', async () => {
    const refused = () => ({ ok: false, error: { code: 'undo_refused', message: 'no', reason: 'not_undoable' } }) as Envelope<never>
    const w = await go(`https://www.youtube.com/watch?v=${VIDEO}`, { 'videos.state': () => okEnv({ changed: 1, change_id: 62 }), 'change.undo': refused }, page)
    part(w, 'later')!.click()
    await settle()
    part(w, 'notice-undo')!.click()
    await settle()
    expect(noticeText(w)).toBe(t('sidebar', 'undo_not_undoable'))
    part(w, 'later')!.click()
    await settle()
    expect(w.sent.filter(([type]) => type === 'videos.state')).toHaveLength(1)
    expect(noticeText(w)).toBe(t('sidebar', 'n_later_already'))
  })

  it('an Undo click that is not the person\'s sends nothing', async () => {
    const notUndo = (e: Event) => !(e.currentTarget as Element | null)?.matches?.('[data-part="notice-undo"]')
    const w = await go(`https://www.youtube.com/watch?v=${VIDEO}`, { 'videos.state': () => okEnv({ changed: 1, change_id: 62 }) }, { ...page, trusted: notUndo })
    part(w, 'later')!.click()
    await settle()
    part(w, 'notice-undo')!.click()
    await settle()
    expect(w.sent.filter(([type]) => type === 'change.undo')).toEqual([])
  })

  it('neither the writes nor their Undo reach the unsubscribe queue', async () => {
    const w = await go(`https://www.youtube.com/watch?v=${VIDEO}`, { 'videos.state': () => okEnv({ changed: 1, change_id: 62 }), 'playlist.add': () => added(63) }, page)
    part(w, 'later')!.click()
    await settle()
    part(w, 'notice-undo')!.click()
    await settle()
    part(w, 'playlist')!.click()
    await settle()
    q(w, `[data-playlist="${PL}"]`)!.click()
    await settle()
    part(w, 'notice-undo')!.click()
    await settle()
    expect(w.sent.map(([type]) => type).filter((type) => /queue|unsub/i.test(type))).toEqual([])
  })
})

// ------------------------------------------------------------------ drag data

describe('a drag', () => {
  it('carries no channel or folder id, and no text a page field would paste', async () => {
    const w = await go('https://www.youtube.com/')
    await editOn(w)
    act(w, 'none', 'open')!.click()
    await settle()
    const data: Array<[string, string]> = []
    const start = (el: HTMLElement) => {
      const e = new Event('dragstart', { bubbles: true })
      Object.defineProperty(e, 'dataTransfer', { value: { setData: (type: string, v: string) => data.push([type, v]), effectAllowed: 'all', dropEffect: 'none' } })
      el.dispatchEvent(e)
    }
    start(row(w, `c:${UC2}`)!)
    start(row(w, 'f:f_music')!)
    expect(data.length).toBeGreaterThan(0)
    expect(new Set(data.map(([, v]) => v)).size).toBe(1)
    for (const [type, v] of data) {
      expect(type).not.toBe('text/plain')
      expect(type).not.toBe('text/uri-list')
      expect(v).not.toMatch(/UC|f_|@/)
    }
    // the drop still works: the id stays in memory
    row(w, 'f:f_music')!.dispatchEvent(new Event('dragend', { bubbles: true }))
    start(row(w, `c:${UC2}`)!)
    row(w, 'f:f_music')!.dispatchEvent(new Event('drop', { bubbles: true, cancelable: true }))
    await settle()
    expect(w.sent).toContainEqual(['channel.update', { channel_id: UC2, folder_id: 'f_music' }])
  })
})
