// The "this channel" card at the top of the bar, on a channel page or a video page.
//  - It finds the channel from the address and the page data (never from YouTube's buttons); when that is not certain
//    the card does not show, and nothing is asked.
//  - Unknown channel: "Follow in HermesTube". Known: a star and the folder picker (with "No folder" and "New folder…").
//    Video page: "Watch later" and "Add to playlist".
//  - It follows YouTube's navigation without a reload.
//  - Every write needs a real click, changes the card at once, and goes back with a clear sentence when Hermes says no
//    or is closed. A change shows a short notice with Undo, which undoes exactly that change.
//  - Nothing here reaches the unsubscribe queue.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Channel, Envelope, ExtChannelView, ExtState } from '../../shared/api-types'
import { createSidebarModule } from '../src/content/sidebar/index'
import { BAR_ACTIONS } from '../src/content/sidebar/actions'
import { channelFromPath, pageChannel } from '../src/content/sidebar/page-channel'
import type { ContentContext, ContentStateListener } from '../src/lib/content'
import { setLanguage, t } from '../src/lib/i18n'
import { BROWSER_PREFS_DEFAULTS } from '../src/lib/bar'
import { EXT_CHANNEL_UNKNOWN, EXT_CHANNEL_VIEW_EXAMPLE, EXT_FOLLOW_EXAMPLE, EXT_PLAYLISTS_EXAMPLE, EXT_STATE_EXAMPLE } from './contract-examples'
import { chromeFake } from './setup-chrome'

const UC = 'UCBJycsmduvYEL83R_U4JriQ'
const UC2 = 'UCsBjURrPoezykLs9EqgamOA'
const VIDEO = 'dQw4w9WgXcQ'
const VIDEO2 = 'aaaaaaaaaaa'

const FOLDERS: ExtState['folders'] = [
  { folder_id: 'f_tech', name: 'Tech', count: 6, parent_id: null, favorite: true, sort: 0 },
  { folder_id: 'f_ai', name: 'AI', count: 4, parent_id: 'f_tech', favorite: false, sort: 0 },
  { folder_id: 'f_music', name: 'Music', count: 3, parent_id: null, favorite: false, sort: 1 }
]

const state = (): ExtState => ({ ...EXT_STATE_EXAMPLE, language: 'en', folders: FOLDERS, prefs: { ...BROWSER_PREFS_DEFAULTS, bar_position: 'right', updated_at: 1 } })

const channel = (over: Partial<Channel> = {}): Channel => ({ ...EXT_CHANNEL_VIEW_EXAMPLE.channel!, id: UC, title: 'Marques Brownlee', folder_id: 'f_ai', favorite: false, relation: 'subscribed', ...over })
const known = (over: Partial<Channel> = {}): ExtChannelView => ({ ...EXT_CHANNEL_VIEW_EXAMPLE, channel: channel(over) })

type Handler = (payload: unknown) => Envelope<unknown> | Promise<Envelope<unknown>>
const okEnv = <T>(data: T): Envelope<T> => ({ ok: true, data }) as Envelope<T>
const down = (): Envelope<never> => ({ ok: false, error: { code: 'ext_endpoint_down', message: 'Open Hermes to reconnect' } })

interface World {
  ctx: ContentContext
  sent: Array<[string, unknown]>
  roots: Record<string, ShadowRoot>
  mod: ReturnType<typeof createSidebarModule>
  setUrl(href: string): void
}

function world(href: string, handlers: Record<string, Handler> = {}, opts: { trusted?: boolean; noticeMs?: number } = {}): World {
  const listeners = new Set<ContentStateListener>()
  const sent: Array<[string, unknown]> = []
  const roots: Record<string, ShadowRoot> = {}
  let url = new URL(href)
  const all: Record<string, Handler> = {
    'conn.status': () => okEnv({ state: 'connected', port: 47615, device_id: 'dev_1', last_ok_at: null, error: null }),
    'feed.get': () => okEnv({ items: [], next_cursor: null, counts: { total: 0, new: 0 } }),
    'channel.get': () => okEnv(known()),
    'channel.update': (p) => okEnv({ channel: channel(p as Partial<Channel>), change_id: 57 }),
    'channel.follow': () => okEnv(EXT_FOLLOW_EXAMPLE),
    'folder.create': (p) => okEnv({ folder: { id: 'f_new', name: (p as { name: string }).name, parent_id: null, color: null, sort: 3, favorite: false }, change_id: 59 }),
    'change.undo': () => okEnv({ undone: [] }),
    'playlists.get': () => okEnv({ ...EXT_PLAYLISTS_EXAMPLE, member_of: [] }),
    'playlist.add': () => okEnv({ playlist: EXT_PLAYLISTS_EXAMPLE.items[0], changed: 1 }),
    'videos.state': () => okEnv({ changed: 1 }),
    ...handlers
  }
  const ctx: ContentContext = {
    url,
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
  const mod = createSidebarModule({
    inspect: (kind, root) => (roots[kind] = root),
    url: () => url,
    trusted: opts.trusted === false ? undefined : () => true,
    noticeMs: opts.noticeMs
  })
  return {
    ctx,
    sent,
    roots,
    mod,
    setUrl(h) {
      url = new URL(h)
    }
  }
}

const settle = async () => {
  for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0))
  await chromeFake().flush()
}

let live: World[] = []
async function go(href: string, handlers?: Record<string, Handler>, opts: { trusted?: boolean; page?: string; noticeMs?: number } = {}): Promise<World> {
  document.body.innerHTML = opts.page ?? ''
  await chrome.storage.local.set({ bar_ui: { collapsed: false, dock_open: true } })
  const w = world(href, handlers, opts)
  live.push(w)
  await w.mod.start(w.ctx)
  await settle()
  await openDock(w)
  return w
}

/** A video page starts with the dock collapsed: open it as the person would. */
async function openDock(w: World): Promise<void> {
  const handle = w.roots.dock?.querySelector<HTMLElement>('[data-part="handle"]')
  if (!handle) return
  handle.click()
  await settle()
}

const q = <T extends Element = HTMLElement>(w: World, sel: string) => w.roots.dock.querySelector<T & HTMLElement>(sel)
const part = (w: World, name: string) => q(w, `[data-part="${name}"]`)
const types = (w: World) => w.sent.map(([type]) => type)
const writes = (w: World) => w.sent.filter(([type]) => (BAR_ACTIONS as readonly string[]).includes(type))

/** The watch page as YouTube draws it: the player area with the video id and the owner link. */
const watchPage = (videoId: string, ownerHref: string) =>
  `<ytd-app><ytd-watch-flexy video-id="${videoId}"><div id="owner"><ytd-video-owner-renderer><a href="${ownerHref}">Owner</a></ytd-video-owner-renderer></div></ytd-watch-flexy></ytd-app>`

beforeEach(() => setLanguage('en'))
afterEach(() => {
  for (const w of live) w.mod.stop()
  live = []
  document.body.innerHTML = ''
})

// ------------------------------------------------------------------ which channel

describe('the page channel, only when certain', () => {
  const doc = (html: string) => {
    const d = document.implementation.createHTMLDocument('x')
    d.body.innerHTML = html
    return d
  }
  it('channel pages: /channel/UC… and /@handle (any tab after them)', () => {
    expect(pageChannel(new URL(`https://www.youtube.com/channel/${UC}/videos`), doc(''))).toMatchObject({ ref: UC, channelId: UC, kind: 'channel' })
    expect(pageChannel(new URL('https://www.youtube.com/@mkbhd'), doc(''))).toMatchObject({ ref: '@mkbhd', handle: '@mkbhd' })
    expect(pageChannel(new URL('https://www.youtube.com/@mkbhd/shorts'), doc(''))?.ref).toBe('@mkbhd')
    expect(channelFromPath('/@caf%C3%A9')?.handle).toBe('@café')
  })
  it('not certain: legacy names, home, search, Shorts, another host', () => {
    for (const href of ['https://www.youtube.com/c/mkbhd', 'https://www.youtube.com/user/x', 'https://www.youtube.com/', 'https://www.youtube.com/results?search_query=a', `https://www.youtube.com/shorts/${VIDEO}`, 'https://m.youtube.com/@mkbhd', `https://www.youtube.com/channel/UCshort`]) {
      expect(pageChannel(new URL(href), doc('')), href).toBeNull()
    }
  })
  it("video page: the owner link of the video that is shown; the id beats the handle", () => {
    const u = new URL(`https://www.youtube.com/watch?v=${VIDEO}`)
    expect(pageChannel(u, doc(watchPage(VIDEO, `/channel/${UC}`)))).toMatchObject({ ref: UC, videoId: VIDEO, kind: 'video' })
    expect(pageChannel(u, doc(watchPage(VIDEO, '/@mkbhd')))).toMatchObject({ ref: '@mkbhd', videoId: VIDEO })
  })
  it('video page while the old video is still drawn, or with no owner anywhere: no answer', () => {
    const u = new URL(`https://www.youtube.com/watch?v=${VIDEO}`)
    expect(pageChannel(u, doc(watchPage(VIDEO2, `/channel/${UC}`)))).toBeNull()
    expect(pageChannel(u, doc('<ytd-watch-flexy video-id="dQw4w9WgXcQ"></ytd-watch-flexy>'))).toBeNull()
    expect(pageChannel(new URL('https://www.youtube.com/watch?v=bad'), doc(watchPage('bad', `/channel/${UC}`)))).toBeNull()
  })
  it("video page from the inline player response, only when it is this video's", () => {
    const u = new URL(`https://www.youtube.com/watch?v=${VIDEO}`)
    const script = (vid: string) => `<script>var ytInitialPlayerResponse = {"videoDetails":{"videoId":"${vid}","channelId":"${UC}"}};</script>`
    expect(pageChannel(u, doc(script(VIDEO)))?.ref).toBe(UC)
    expect(pageChannel(u, doc(script(VIDEO2)))).toBeNull()
  })
})

// ------------------------------------------------------------------ the card

describe('the card', () => {
  it('not certain: no card and nothing asked', async () => {
    const w = await go('https://www.youtube.com/c/legacy')
    expect(part(w, 'card')).toBeNull()
    expect(types(w)).not.toContain('channel.get')
  })

  it('unknown channel: "Follow in HermesTube"; a real click follows and shows the notice with Undo', async () => {
    const w = await go(`https://www.youtube.com/channel/${UC2}`, { 'channel.get': () => okEnv(EXT_CHANNEL_UNKNOWN) })
    expect(w.sent).toContainEqual(['channel.get', { id: UC2 }])
    const follow = part(w, 'follow')!
    expect(follow.textContent).toContain('Follow in HermesTube')
    expect(part(w, 'card-star')).toBeNull()
    follow.click()
    await settle()
    expect(w.sent).toContainEqual(['channel.follow', { url_or_handle: UC2 }])
    expect(part(w, 'notice-text')!.textContent).toContain('Fireship')
    expect(part(w, 'card-star')).not.toBeNull() // the card now shows the followed channel
    part(w, 'notice-undo')!.click()
    await settle()
    expect(w.sent).toContainEqual(['change.undo', { change_id: 58 }])
  })

  it('a channel that is ex or ignored is offered "Follow" too', async () => {
    const w = await go(`https://www.youtube.com/channel/${UC}`, { 'channel.get': () => okEnv(known({ relation: 'ex', folder_id: null })) })
    expect(part(w, 'follow')).not.toBeNull()
  })

  it('a handle page asks by handle and follows by handle', async () => {
    const w = await go('https://www.youtube.com/@fireship', { 'channel.get': () => okEnv(EXT_CHANNEL_UNKNOWN) })
    expect(w.sent).toContainEqual(['channel.get', { id: '@fireship' }])
    part(w, 'follow')!.click()
    await settle()
    expect(w.sent).toContainEqual(['channel.follow', { url_or_handle: '@fireship' }])
  })

  it('known channel: title, star and the current folder', async () => {
    const w = await go(`https://www.youtube.com/channel/${UC}`)
    expect(part(w, 'card-title')!.textContent).toBe('Marques Brownlee')
    const star = part(w, 'card-star')!
    expect(star.getAttribute('aria-pressed')).toBe('false')
    expect(star.getAttribute('aria-label')).toBeTruthy()
    const select = part(w, 'card-folder') as HTMLSelectElement
    expect(select.value).toBe('f_ai')
    expect(select.getAttribute('aria-label') || select.labels?.length).toBeTruthy()
    const options = [...select.options].map((o) => o.value)
    expect(options).toEqual(['', 'f_tech', 'f_ai', 'f_music', '__new'])
    expect(select.options[0].textContent).toBe('No folder')
    expect(select.options[4].textContent).toBe('New folder…')
  })

  it('star: the card changes at once, the write goes out, Undo calls the right route with the right id', async () => {
    let answer!: (e: Envelope<unknown>) => void
    const w = await go(`https://www.youtube.com/channel/${UC}`, { 'channel.update': () => new Promise((r) => (answer = r)) })
    part(w, 'card-star')!.click()
    await settle()
    expect(part(w, 'card-star')!.getAttribute('aria-pressed')).toBe('true') // optimistic
    expect(w.sent).toContainEqual(['channel.update', { channel_id: UC, favorite: true }])
    answer(okEnv({ channel: channel({ favorite: true }), change_id: 81 }))
    await settle()
    expect(part(w, 'notice-undo')).not.toBeNull()
    part(w, 'notice-undo')!.click()
    await settle()
    expect(w.sent.filter(([type]) => type === 'change.undo')).toEqual([['change.undo', { change_id: 81 }]])
  })

  it('Hermes closed: the star goes back and a clear sentence says why', async () => {
    const w = await go(`https://www.youtube.com/channel/${UC}`, { 'channel.update': down })
    part(w, 'card-star')!.click()
    await settle()
    expect(part(w, 'card-star')!.getAttribute('aria-pressed')).toBe('false')
    const text = part(w, 'notice-text')!.textContent!
    expect(text).toMatch(/Hermes/)
    expect(text).not.toMatch(/ext_endpoint_down|undefined|null/)
    expect(part(w, 'notice-undo')).toBeNull()
  })

  it('Hermes refuses: the folder goes back too', async () => {
    const w = await go(`https://www.youtube.com/channel/${UC}`, { 'channel.update': () => ({ ok: false, error: { code: 'not_found', message: 'gone' } }) })
    const select = part(w, 'card-folder') as HTMLSelectElement
    select.value = 'f_music'
    select.dispatchEvent(new Event('change', { bubbles: true }))
    await settle()
    expect(w.sent).toContainEqual(['channel.update', { channel_id: UC, folder_id: 'f_music' }])
    expect((part(w, 'card-folder') as HTMLSelectElement).value).toBe('f_ai')
    expect(part(w, 'notice-text')!.textContent).toBeTruthy()
  })

  it('move to "No folder" sends folder_id null', async () => {
    const w = await go(`https://www.youtube.com/channel/${UC}`)
    const select = part(w, 'card-folder') as HTMLSelectElement
    select.value = ''
    select.dispatchEvent(new Event('change', { bubbles: true }))
    await settle()
    expect(w.sent).toContainEqual(['channel.update', { channel_id: UC, folder_id: null }])
    expect(part(w, 'notice-undo')).not.toBeNull()
  })

  it('"New folder…": a name, then Create makes the folder and moves the channel in one change', async () => {
    const w = await go(`https://www.youtube.com/channel/${UC}`)
    const select = part(w, 'card-folder') as HTMLSelectElement
    select.value = '__new'
    select.dispatchEvent(new Event('change', { bubbles: true }))
    await settle()
    expect(writes(w)).toEqual([]) // choosing it writes nothing yet
    const input = part(w, 'new-folder-name') as HTMLInputElement
    expect(input).not.toBeNull()
    input.value = 'Gadgets'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    part(w, 'new-folder-create')!.click()
    await settle()
    expect(w.sent).toContainEqual(['folder.create', { name: 'Gadgets', channel_id: UC }])
    part(w, 'notice-undo')!.click()
    await settle()
    expect(w.sent).toContainEqual(['change.undo', { change_id: 59 }])
  })

  it('"New folder…" can be cancelled; an empty name sends nothing', async () => {
    const w = await go(`https://www.youtube.com/channel/${UC}`)
    const select = part(w, 'card-folder') as HTMLSelectElement
    select.value = '__new'
    select.dispatchEvent(new Event('change', { bubbles: true }))
    await settle()
    part(w, 'new-folder-create')!.click()
    await settle()
    expect(writes(w)).toEqual([])
    part(w, 'new-folder-cancel')!.click()
    await settle()
    expect(part(w, 'new-folder-name')).toBeNull()
    expect((part(w, 'card-folder') as HTMLSelectElement).value).toBe('f_ai')
  })

  it('video page: Watch later and Add to playlist', async () => {
    const w = await go(`https://www.youtube.com/watch?v=${VIDEO}`, {}, { page: watchPage(VIDEO, `/channel/${UC}`) })
    expect(w.sent).toContainEqual(['channel.get', { id: UC }])
    part(w, 'later')!.click()
    await settle()
    expect(w.sent).toContainEqual(['videos.state', { video_ids: [VIDEO], state: 'later' }])
    expect(part(w, 'notice-text')!.textContent).toBeTruthy()
    const add = part(w, 'playlist')!
    expect(add.getAttribute('aria-expanded')).toBe('false')
    add.click()
    await settle()
    expect(w.sent).toContainEqual(['playlists.get', { video_id: VIDEO }])
    const pick = q(w, '[data-playlist="pl_3f9a1c2b7d4e"]')!
    expect(pick.textContent).toContain('Physics')
    pick.click()
    await settle()
    expect(w.sent).toContainEqual(['playlist.add', { playlist_id: 'pl_3f9a1c2b7d4e', video_ids: [VIDEO] }])
  })

  it('channel page: no video actions', async () => {
    const w = await go(`https://www.youtube.com/channel/${UC}`)
    expect(part(w, 'later')).toBeNull()
    expect(part(w, 'playlist')).toBeNull()
  })

  it('no playlists yet: a sentence instead of an empty list', async () => {
    const w = await go(`https://www.youtube.com/watch?v=${VIDEO}`, { 'playlists.get': () => okEnv({ items: [], member_of: [] }) }, { page: watchPage(VIDEO, `/channel/${UC}`) })
    part(w, 'playlist')!.click()
    await settle()
    expect(part(w, 'playlists-empty')!.textContent).toBeTruthy()
  })

  it('Hermes closed when the card asks: one sentence, no buttons', async () => {
    const w = await go(`https://www.youtube.com/channel/${UC}`, { 'channel.get': down })
    expect(part(w, 'card-note')!.textContent).toMatch(/Hermes/)
    expect(part(w, 'follow')).toBeNull()
    expect(part(w, 'card-star')).toBeNull()
  })

  it('the bar is disconnected: the card actions go away (the bar already says why)', async () => {
    const w = await go(`https://www.youtube.com/channel/${UC}`, {
      'conn.status': () => okEnv({ state: 'reconnect_needed', port: null, device_id: null, last_ok_at: null, error: null })
    })
    expect(part(w, 'card-star')).toBeNull()
    expect(part(w, 'follow')).toBeNull()
  })
})

// ------------------------------------------------------------------ navigation

describe('the card follows YouTube navigation', () => {
  it('a SPA switch to another channel swaps the card; to a page without a channel removes it', async () => {
    const w = await go(`https://www.youtube.com/channel/${UC}`)
    expect(part(w, 'card-title')!.textContent).toBe('Marques Brownlee')
    w.setUrl(`https://www.youtube.com/channel/${UC2}`)
    document.dispatchEvent(new Event('yt-navigate-finish'))
    await settle()
    expect(w.sent).toContainEqual(['channel.get', { id: UC2 }])
    // the answer for UC2 (the default handler answers MKBHD; ask for the right one)
    w.setUrl('https://www.youtube.com/feed/subscriptions')
    document.dispatchEvent(new Event('yt-navigate-finish'))
    await settle()
    expect(part(w, 'card')).toBeNull()
  })

  it('a late answer for the previous page never lands on the new one', async () => {
    const answers: Record<string, (e: Envelope<unknown>) => void> = {}
    const w = await go(`https://www.youtube.com/channel/${UC}`, {
      'channel.get': (p) => new Promise((r) => (answers[(p as { id: string }).id] = r))
    })
    w.setUrl(`https://www.youtube.com/channel/${UC2}`)
    document.dispatchEvent(new Event('yt-navigate-finish'))
    await settle()
    answers[UC2](okEnv(known({ id: UC2, title: 'Fireship' })))
    await settle()
    answers[UC](okEnv(known({ title: 'Marques Brownlee' })))
    await settle()
    expect(part(w, 'card-title')!.textContent).toBe('Fireship')
  })

  it("video page: the card waits until the new video's owner is drawn", async () => {
    const w = await go(`https://www.youtube.com/watch?v=${VIDEO}`, {}, { page: watchPage(VIDEO, `/channel/${UC}`) })
    expect(part(w, 'card')).not.toBeNull()
    // SPA switch: the address changes first, the old video is still drawn
    w.setUrl(`https://www.youtube.com/watch?v=${VIDEO2}`)
    document.dispatchEvent(new Event('yt-navigate-finish'))
    await settle()
    await openDock(w)
    expect(part(w, 'dock-body')).not.toBeNull()
    expect(part(w, 'card')).toBeNull()
    const asked = w.sent.filter(([type]) => type === 'channel.get').length
    // YouTube draws the new video
    document.querySelector('ytd-watch-flexy')!.setAttribute('video-id', VIDEO2)
    document.querySelector('ytd-video-owner-renderer a')!.setAttribute('href', `/channel/${UC2}`)
    // the card looks again a moment later: wait for that, not for a fixed time
    await expect.poll(() => w.sent.filter(([type]) => type === 'channel.get').length, { timeout: 5000 }).toBe(asked + 1)
    await settle()
    expect(w.sent.filter(([type]) => type === 'channel.get').at(-1)).toEqual(['channel.get', { id: UC2 }])
    expect(part(w, 'card')).not.toBeNull()
  })
})

// ------------------------------------------------------------------ only a real click writes

describe('only a real click writes', () => {
  it('synthetic clicks and changes from the page write nothing', async () => {
    const w = await go(`https://www.youtube.com/watch?v=${VIDEO}`, { 'channel.get': () => okEnv(known()) }, { trusted: false, page: watchPage(VIDEO, `/channel/${UC}`) })
    part(w, 'card-star')!.click()
    const select = part(w, 'card-folder') as HTMLSelectElement
    select.value = 'f_music'
    select.dispatchEvent(new Event('change', { bubbles: true }))
    part(w, 'later')!.click()
    await settle()
    expect(writes(w)).toEqual([])
    expect(part(w, 'card-star')!.getAttribute('aria-pressed')).toBe('false')
    expect((part(w, 'card-folder') as HTMLSelectElement).value).toBe('f_ai')
  })

  it('unknown channel: a synthetic click does not follow', async () => {
    const w = await go(`https://www.youtube.com/channel/${UC2}`, { 'channel.get': () => okEnv(EXT_CHANNEL_UNKNOWN) }, { trusted: false })
    part(w, 'follow')!.click()
    await settle()
    expect(writes(w)).toEqual([])
  })
})

// ------------------------------------------------------------------ the queue

describe('nothing reaches the unsubscribe queue', () => {
  it('every card action: no queue message, and the bar may not send one', async () => {
    const w = await go(`https://www.youtube.com/watch?v=${VIDEO}`, {}, { page: watchPage(VIDEO, `/channel/${UC}`) })
    part(w, 'card-star')!.click()
    await settle()
    part(w, 'notice-undo')!.click()
    await settle()
    part(w, 'later')!.click()
    part(w, 'playlist')!.click()
    await settle()
    q(w, '[data-playlist="pl_3f9a1c2b7d4e"]')!.click()
    await settle()
    expect(types(w).filter((type) => type.startsWith('queue.') || type.startsWith('sync.'))).toEqual([])
    expect(BAR_ACTIONS.some((type) => type.startsWith('queue.'))).toBe(false)
  })
})
