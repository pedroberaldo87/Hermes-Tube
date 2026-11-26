// The bar's edit mode, folder and channel stars, and the Undo notice.
//  - A discreet "Edit" button in the header turns it on: the library (folders in tree order with their channels) is
//    read, and a folder can be dragged among its siblings or moved up and down with the keyboard; a channel can be
//    dragged onto another folder or moved with "Move to…". Stars on folders and channels live here too.
//  - Outside edit mode a click on a folder still only opens its videos.
//  - Every change shows at once, goes back with a clear sentence when Hermes says no or is closed, and shows a notice
//    with Undo that undoes exactly that change.
//  - Only real clicks, drags and keys write; nothing reaches the unsubscribe queue.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Envelope, ExtLibrary, ExtState } from '../../shared/api-types'
import { BAR_ACTIONS } from '../src/content/sidebar/actions'
import { createSidebarModule } from '../src/content/sidebar/index'
import { dropOrder, editTree, normalizeLibrary, stepOrder, withOrder } from '../src/content/sidebar/library-model'
import type { ContentContext, ContentStateListener } from '../src/lib/content'
import { catalog, setLanguage, t } from '../src/lib/i18n'
import { BROWSER_PREFS_DEFAULTS } from '../src/lib/bar'
import { EXT_LIBRARY_EXAMPLE, EXT_STATE_EXAMPLE } from './contract-examples'
import { chromeFake } from './setup-chrome'

const UC = 'UCBJycsmduvYEL83R_U4JriQ'
const UC2 = 'UCsBjURrPoezykLs9EqgamOA'

const LIBRARY: ExtLibrary = {
  ...EXT_LIBRARY_EXAMPLE,
  folders: [
    { folder_id: 'f_tech', name: 'Tech', count: 9, parent_id: null, favorite: true, sort: 0 },
    { folder_id: 'f_ai', name: 'AI', count: 4, parent_id: 'f_tech', favorite: false, sort: 0 },
    { folder_id: 'f_web', name: 'Web', count: 1, parent_id: 'f_tech', favorite: false, sort: 1 },
    { folder_id: 'f_music', name: 'Music', count: 0, parent_id: null, favorite: false, sort: 1 },
    { folder_id: 'f_news', name: 'News', count: 2, parent_id: null, favorite: false, sort: 2 }
  ],
  channels: [
    { ...EXT_LIBRARY_EXAMPLE.channels[0], id: UC, title: 'Marques Brownlee', folder_id: 'f_ai', favorite: false },
    { ...EXT_LIBRARY_EXAMPLE.channels[0], id: UC2, title: 'Fireship', folder_id: null, favorite: true, handle: '@fireship' }
  ]
}

const state = (position: 'left' | 'right' = 'right'): ExtState => ({
  ...EXT_STATE_EXAMPLE,
  language: 'en',
  folders: LIBRARY.folders,
  prefs: { ...BROWSER_PREFS_DEFAULTS, bar_position: position, updated_at: 1 }
})

type Handler = (payload: unknown) => Envelope<unknown> | Promise<Envelope<unknown>>
const okEnv = <T>(data: T): Envelope<T> => ({ ok: true, data }) as Envelope<T>
const down = (): Envelope<never> => ({ ok: false, error: { code: 'ext_endpoint_down', message: 'Open Hermes to reconnect' } })

interface World {
  sent: Array<[string, unknown]>
  roots: Record<string, ShadowRoot>
  mod: ReturnType<typeof createSidebarModule>
  ctx: ContentContext
}

function world(handlers: Record<string, Handler> = {}, opts: { trusted?: boolean; position?: 'left' | 'right'; noticeMs?: number } = {}): World {
  const listeners = new Set<ContentStateListener>()
  const sent: Array<[string, unknown]> = []
  const roots: Record<string, ShadowRoot> = {}
  const all: Record<string, Handler> = {
    'conn.status': () => okEnv({ state: 'connected', port: 47615, device_id: 'dev_1', last_ok_at: null, error: null }),
    'feed.get': () => okEnv({ items: [], next_cursor: null, counts: { total: 0, new: 0 } }),
    'library.get': () => okEnv(LIBRARY),
    'channel.update': (p) => okEnv({ channel: { ...LIBRARY.channels[0], ...(p as object) }, change_id: 57 }),
    'folder.update': (p) => okEnv({ folder: { id: (p as { folder_id: string }).folder_id, name: 'x', parent_id: null, color: null, sort: 0, favorite: (p as { favorite: boolean }).favorite }, change_id: 60 }),
    'folders.reorder': () => okEnv({ count: 3, change_id: 61 }),
    'change.undo': () => okEnv({ undone: [] }),
    ...handlers
  }
  const ctx: ContentContext = {
    url: new URL('https://www.youtube.com/'),
    state: state(opts.position),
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
    url: () => new URL('https://www.youtube.com/'),
    trusted: opts.trusted === false ? undefined : () => true,
    noticeMs: opts.noticeMs
  })
  return { sent, roots, mod, ctx }
}

const settle = async () => {
  for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0))
  await chromeFake().flush()
}

let live: World[] = []
async function go(handlers?: Record<string, Handler>, opts: { trusted?: boolean; position?: 'left' | 'right'; noticeMs?: number } = {}): Promise<World> {
  document.body.innerHTML = ''
  await chrome.storage.local.set({ bar_ui: { collapsed: false, dock_open: true } })
  const w = world(handlers, opts)
  live.push(w)
  await w.mod.start(w.ctx)
  await settle()
  return w
}

const root = (w: World) => w.roots.dock
const part = (w: World, name: string) => root(w).querySelector<HTMLElement>(`[data-part="${name}"]`)
const row = (w: World, key: string) => [...root(w).querySelectorAll<HTMLElement>('[data-edit]')].find((el) => el.getAttribute('data-edit') === key) ?? null
const act = (w: World, key: string, name: string) => row(w, key)?.querySelector<HTMLElement>(`:scope > .edit-row [data-act="${name}"]`) ?? null
const writes = (w: World) => w.sent.filter(([type]) => (BAR_ACTIONS as readonly string[]).includes(type))
/** Folder rows in screen order. */
const folderOrder = (w: World) => [...root(w).querySelectorAll('[data-edit^="f:"]')].map((el) => el.getAttribute('data-edit')!.slice(2))

async function editOn(w: World): Promise<void> {
  part(w, 'edit')!.click()
  await settle()
}

function drag(source: HTMLElement, target: HTMLElement): void {
  source.dispatchEvent(new Event('dragstart', { bubbles: true }))
  target.dispatchEvent(new Event('dragover', { bubbles: true, cancelable: true }))
  target.dispatchEvent(new Event('drop', { bubbles: true, cancelable: true }))
  source.dispatchEvent(new Event('dragend', { bubbles: true }))
}

function key(el: HTMLElement, k: string, mods: KeyboardEventInit = {}): void {
  el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...mods }))
}

beforeEach(() => setLanguage('en'))
afterEach(() => {
  for (const w of live) w.mod.stop()
  live = []
  document.body.innerHTML = ''
})

// ------------------------------------------------------------------ pure parts

describe('order and tree', () => {
  it('step and drop orders', () => {
    expect(stepOrder(['a', 'b', 'c'], 'b', -1)).toEqual(['b', 'a', 'c'])
    expect(stepOrder(['a', 'b', 'c'], 'c', 1)).toBeNull()
    expect(dropOrder(['a', 'b', 'c'], 'a', 'c')).toEqual(['b', 'c', 'a'])
    expect(dropOrder(['a', 'b', 'c'], 'c', 'a')).toEqual(['c', 'a', 'b'])
    expect(dropOrder(['a', 'b'], 'a', 'a')).toBeNull()
    expect(dropOrder(['a', 'b'], 'a', 'z')).toBeNull()
  })
  it('the edit tree puts each channel under its folder, the rest under "No folder"; a new order shows at once', () => {
    const lib = normalizeLibrary(LIBRARY)
    const tree = editTree(lib)
    expect(tree.roots.map((n) => n.folder.id)).toEqual(['f_tech', 'f_music', 'f_news'])
    expect(tree.roots[0].children.map((n) => n.folder.id)).toEqual(['f_ai', 'f_web'])
    expect(tree.roots[0].children[0].channels.map((c) => c.id)).toEqual([UC])
    expect(tree.unfiled.map((c) => c.id)).toEqual([UC2])
    expect(editTree(withOrder(lib, ['f_news', 'f_tech', 'f_music'])).roots.map((n) => n.folder.id)).toEqual(['f_news', 'f_tech', 'f_music'])
  })
  it('broken data does not throw', () => {
    expect(normalizeLibrary(null)).toEqual({ folders: [], channels: [] })
    const lib = normalizeLibrary({ folders: [{ folder_id: 'a', parent_id: 'b' }, { folder_id: 'b', parent_id: 'a' }, 7], channels: [null, { id: 3 }] } as unknown as ExtLibrary)
    expect(editTree(lib).roots.length).toBeGreaterThan(0)
  })
})

// ------------------------------------------------------------------ edit mode

describe('edit mode', () => {
  it('a discreet Edit button, with a name and its state; on, it reads the library and shows folders and channels', async () => {
    const w = await go()
    const edit = part(w, 'edit')!
    expect(edit.tagName).toBe('BUTTON')
    expect(edit.getAttribute('aria-pressed')).toBe('false')
    expect(edit.textContent).toBe('Edit')
    await editOn(w)
    expect(part(w, 'edit')!.getAttribute('aria-pressed')).toBe('true')
    expect(w.sent.map(([type]) => type)).toContain('library.get')
    expect(folderOrder(w)).toEqual(['f_tech', 'f_ai', 'f_web', 'f_music', 'f_news'])
    expect(row(w, 'none')).not.toBeNull()
    expect(root(w).querySelector('[role="tree"]')).toBeNull() // the navigation tree is replaced while editing
  })

  it('outside edit mode, a click on a folder only opens its videos (no write)', async () => {
    const w = await go()
    const folder = [...root(w).querySelectorAll<HTMLElement>('[data-key]')].find((el) => el.getAttribute('data-key') === 'f:f_tech')!
    folder.click()
    await settle()
    expect(w.sent.map(([type]) => type)).toContain('feed.get')
    expect(writes(w)).toEqual([])
  })

  it('in edit mode, a click on a folder name writes nothing and opens no videos', async () => {
    const w = await go()
    await editOn(w)
    row(w, 'f:f_tech')!.querySelector<HTMLElement>('.edit-name')!.click()
    await settle()
    expect(writes(w)).toEqual([])
    expect(w.sent.map(([type]) => type)).not.toContain('feed.get')
  })

  it('Done leaves edit mode and the navigation tree comes back', async () => {
    const w = await go()
    await editOn(w)
    part(w, 'edit')!.click()
    await settle()
    expect(part(w, 'edit')!.getAttribute('aria-pressed')).toBe('false')
    expect(root(w).querySelector('[role="tree"]')).not.toBeNull()
  })

  it('the library cannot be read: one sentence', async () => {
    const w = await go({ 'library.get': down })
    await editOn(w)
    expect(part(w, 'edit-status')!.textContent).toMatch(/Hermes/)
  })

  it('the bar is disconnected: no Edit button', async () => {
    const w = await go({ 'conn.status': () => okEnv({ state: 'unauthorized', port: null, device_id: null, last_ok_at: null, error: null }) })
    expect(part(w, 'edit')).toBeNull()
  })

  it('works in the left mount too', async () => {
    document.body.innerHTML = ''
    const w = world({}, { position: 'left' })
    live.push(w)
    document.body.innerHTML =
      '<ytd-app guide-persistent-and-visible=""><tp-yt-app-drawer id="guide" opened="" persistent=""><div id="contentContainer"><ytd-guide-renderer><div id="sections"><ytd-guide-section-renderer><div id="items"><ytd-guide-entry-renderer><a id="endpoint" href="/" title="Home"></a></ytd-guide-entry-renderer></div></ytd-guide-section-renderer><ytd-guide-section-renderer><div id="items"><ytd-guide-entry-renderer><a id="endpoint" href="/feed/channels" title="Subscriptions"></a></ytd-guide-entry-renderer></div></ytd-guide-section-renderer></div></ytd-guide-renderer></div></tp-yt-app-drawer></ytd-app>'
    await w.mod.start(w.ctx)
    await settle()
    const edit = w.roots.section.querySelector<HTMLElement>('[data-part="edit"]')!
    edit.click()
    await settle()
    expect(w.roots.section.querySelector('[data-edit="f:f_tech"]')).not.toBeNull()
  })
})

// ------------------------------------------------------------------ reorder folders

describe('reorder folders', () => {
  it('drag a folder onto a sibling: the order changes at once and goes out with every sibling id', async () => {
    let answer!: (e: Envelope<unknown>) => void
    const w = await go({ 'folders.reorder': () => new Promise((r) => (answer = r)) })
    await editOn(w)
    drag(row(w, 'f:f_news')!, row(w, 'f:f_tech')!)
    await settle()
    expect(w.sent).toContainEqual(['folders.reorder', { ids: ['f_news', 'f_tech', 'f_music'] }])
    expect(folderOrder(w)).toEqual(['f_news', 'f_tech', 'f_ai', 'f_web', 'f_music'])
    answer(okEnv({ count: 3, change_id: 61 }))
    await settle()
    part(w, 'notice-undo')!.click()
    await settle()
    expect(w.sent).toContainEqual(['change.undo', { change_id: 61 }])
  })

  it('a folder dropped on a folder that is not a sibling: nothing happens', async () => {
    const w = await go()
    await editOn(w)
    drag(row(w, 'f:f_ai')!, row(w, 'f:f_music')!)
    await settle()
    expect(writes(w)).toEqual([])
  })

  it('keyboard: Alt+Arrow keys and the up and down buttons move a folder among its siblings', async () => {
    const w = await go()
    await editOn(w)
    key(act(w, 'f:f_music', 'star')!, 'ArrowUp', { altKey: true })
    await settle()
    expect(w.sent).toContainEqual(['folders.reorder', { ids: ['f_music', 'f_tech', 'f_news'] }])
    act(w, 'f:f_ai', 'down')!.click()
    await settle()
    expect(w.sent).toContainEqual(['folders.reorder', { ids: ['f_web', 'f_ai'] }])
    // first and last cannot move further
    expect(act(w, 'f:f_web', 'up')!.hasAttribute('disabled')).toBe(true)
    expect(act(w, 'f:f_ai', 'down')!.hasAttribute('disabled')).toBe(true)
    // the buttons have names
    expect(act(w, 'f:f_ai', 'up')!.getAttribute('aria-label')).toContain('AI')
  })

  it('Hermes closed: the order goes back and a clear sentence says why', async () => {
    const w = await go({ 'folders.reorder': down })
    await editOn(w)
    drag(row(w, 'f:f_news')!, row(w, 'f:f_tech')!)
    await settle()
    expect(folderOrder(w)).toEqual(['f_tech', 'f_ai', 'f_web', 'f_music', 'f_news'])
    expect(part(w, 'notice-text')!.textContent).toMatch(/Hermes/)
    expect(part(w, 'notice-undo')).toBeNull()
  })
})

// ------------------------------------------------------------------ move channels

describe('move a channel', () => {
  it('drag a channel onto another folder (or onto "No folder")', async () => {
    const w = await go()
    await editOn(w)
    act(w, 'none', 'open')!.click()
    await settle()
    drag(row(w, `c:${UC2}`)!, row(w, 'f:f_music')!)
    await settle()
    expect(w.sent).toContainEqual(['channel.update', { channel_id: UC2, folder_id: 'f_music' }])
    act(w, 'f:f_ai', 'open')!.click()
    await settle()
    drag(row(w, `c:${UC}`)!, row(w, 'none')!)
    await settle()
    expect(w.sent).toContainEqual(['channel.update', { channel_id: UC, folder_id: null }])
  })

  it('the channel shows under its new folder at once; Hermes refusing puts it back', async () => {
    const w = await go({ 'channel.update': () => ({ ok: false, error: { code: 'busy', message: 'busy' } }) })
    await editOn(w)
    act(w, 'f:f_ai', 'open')!.click()
    act(w, 'f:f_music', 'open')!.click()
    await settle()
    drag(row(w, `c:${UC}`)!, row(w, 'f:f_music')!)
    await settle()
    expect(row(w, `c:${UC}`)!.closest('[data-edit^="f:"]')!.getAttribute('data-edit')).toBe('f:f_ai')
    expect(part(w, 'notice-text')!.textContent).toMatch(/busy|moment/i)
  })

  it('the channel shows under its new folder before Hermes answers', async () => {
    let answer!: (e: Envelope<unknown>) => void
    const w = await go({ 'channel.update': () => new Promise((r) => (answer = r)) })
    await editOn(w)
    act(w, 'f:f_ai', 'open')!.click()
    act(w, 'f:f_music', 'open')!.click()
    await settle()
    drag(row(w, `c:${UC}`)!, row(w, 'f:f_music')!)
    await settle()
    expect(row(w, `c:${UC}`)!.closest('[data-edit^="f:"]')!.getAttribute('data-edit')).toBe('f:f_music')
    answer(okEnv({ channel: { ...LIBRARY.channels[0], folder_id: 'f_music' }, change_id: 57 }))
    await settle()
    expect(part(w, 'notice-undo')).not.toBeNull()
  })

  it('keyboard: "Move to…" opens a folder picker with a name; choosing moves', async () => {
    const w = await go()
    await editOn(w)
    act(w, 'f:f_ai', 'open')!.click()
    await settle()
    act(w, `c:${UC}`, 'move')!.click()
    await settle()
    const select = row(w, `c:${UC}`)!.querySelector<HTMLSelectElement>('[data-act="move-select"]')!
    expect(select.getAttribute('aria-label')).toContain('Marques Brownlee')
    expect([...select.options].map((o) => o.value)).toEqual(['', 'f_tech', 'f_ai', 'f_web', 'f_music', 'f_news'])
    select.value = 'f_news'
    select.dispatchEvent(new Event('change', { bubbles: true }))
    await settle()
    expect(w.sent).toContainEqual(['channel.update', { channel_id: UC, folder_id: 'f_news' }])
  })
})

// ------------------------------------------------------------------ stars

describe('stars on folders and channels', () => {
  it('a folder star: pressed state, name, write, Undo with its id', async () => {
    const w = await go()
    await editOn(w)
    const star = act(w, 'f:f_music', 'star')!
    expect(star.getAttribute('aria-pressed')).toBe('false')
    expect(star.getAttribute('aria-label')).toContain('Music')
    star.click()
    await settle()
    expect(w.sent).toContainEqual(['folder.update', { folder_id: 'f_music', favorite: true }])
    expect(act(w, 'f:f_music', 'star')!.getAttribute('aria-pressed')).toBe('true')
    part(w, 'notice-undo')!.click()
    await settle()
    expect(w.sent).toContainEqual(['change.undo', { change_id: 60 }])
  })

  it('a channel star', async () => {
    const w = await go()
    await editOn(w)
    act(w, 'none', 'open')!.click()
    await settle()
    act(w, `c:${UC2}`, 'star')!.click()
    await settle()
    expect(w.sent).toContainEqual(['channel.update', { channel_id: UC2, favorite: false }])
  })

  it('Hermes closed: the star goes back', async () => {
    const w = await go({ 'folder.update': down })
    await editOn(w)
    act(w, 'f:f_tech', 'star')!.click()
    await settle()
    expect(act(w, 'f:f_tech', 'star')!.getAttribute('aria-pressed')).toBe('true')
    expect(part(w, 'notice-text')!.textContent).toMatch(/Hermes/)
  })
})

// ------------------------------------------------------------------ undo notice

describe('the Undo notice', () => {
  it('goes away by itself after a few seconds', async () => {
    const w = await go({}, { noticeMs: 30 })
    await editOn(w)
    // every text the notice shows, whatever the timing (a busy machine runs timers late, or the 30 ms pass in a settle)
    const seen: string[] = []
    const watch = new MutationObserver(() => seen.push(part(w, 'notice-text')!.textContent ?? ''))
    watch.observe(root(w), { subtree: true, childList: true, characterData: true })
    act(w, 'f:f_music', 'star')!.click()
    // waits for the notice to come and go, not for a fixed time
    await expect.poll(() => seen.some((text) => text.includes('Music')), { timeout: 5000 }).toBe(true)
    await expect.poll(() => part(w, 'notice-text')!.textContent, { timeout: 5000 }).toBe('')
    watch.disconnect()
    expect(part(w, 'notice-undo')).toBeNull()
  })

  it('after Undo the library is read again; an Undo Hermes refuses says so', async () => {
    const w = await go({ 'change.undo': () => ({ ok: false, error: { code: 'undo_refused', message: 'no', reason: 'other_actor' } }) })
    await editOn(w)
    const reads = () => w.sent.filter(([type]) => type === 'library.get').length
    act(w, 'f:f_music', 'star')!.click()
    await settle()
    part(w, 'notice-undo')!.click()
    await settle()
    expect(part(w, 'notice-text')!.textContent).toMatch(/Hermes/)
    expect(reads()).toBeGreaterThanOrEqual(1)
  })

  it('is announced politely and its button has a name', async () => {
    const w = await go()
    await editOn(w)
    act(w, 'f:f_music', 'star')!.click()
    await settle()
    const status = root(w).querySelector('[data-part="notice-slot"] [role="status"]')!
    expect(status.getAttribute('aria-live')).toBe('polite')
    expect(status.textContent).toContain('Music')
    expect(part(w, 'notice-undo')!.textContent).toBe('Undo')
  })
})

// ------------------------------------------------------------------ only real events write

describe('only real clicks, drags and keys write', () => {
  it('synthetic drag, drop, key and clicks from the page: nothing written, nothing changed', async () => {
    const w = await go({}, { trusted: false })
    await editOn(w) // entering edit mode is not a write (it only changes what the bar shows)
    expect(part(w, 'edit')!.getAttribute('aria-pressed')).toBe('true')
    expect(writes(w)).toEqual([])
    drag(row(w, 'f:f_news')!, row(w, 'f:f_tech')!)
    key(act(w, 'f:f_music', 'star')!, 'ArrowUp', { altKey: true })
    act(w, 'f:f_music', 'star')!.click()
    act(w, 'f:f_ai', 'down')!.click()
    await settle()
    expect(writes(w)).toEqual([])
    expect(folderOrder(w)).toEqual(['f_tech', 'f_ai', 'f_web', 'f_music', 'f_news'])
  })
})

// ------------------------------------------------------------------ texts

describe('texts', () => {
  it('every new text exists in both languages, with no dash', () => {
    const en = catalog('en', 'sidebar')
    const pt = catalog('pt-BR', 'sidebar')
    expect(Object.keys(pt).sort()).toEqual(Object.keys(en).sort())
    for (const k of ['edit', 'edit_title', 'follow', 'watch_later', 'add_playlist', 'no_folder', 'new_folder', 'undo', 'card_label']) {
      expect(en[k], k).toBeTruthy()
      expect(pt[k], k).toBeTruthy()
    }
    for (const text of [...Object.values(en), ...Object.values(pt)]) expect(text).not.toMatch(/[\u2013\u2014]/)
  })
})

// ------------------------------------------------------------------ the queue

describe('nothing reaches the unsubscribe queue', () => {
  it('a whole edit session sends only library messages', async () => {
    const w = await go()
    await editOn(w)
    drag(row(w, 'f:f_news')!, row(w, 'f:f_tech')!)
    await settle()
    act(w, 'f:f_music', 'star')!.click()
    await settle()
    part(w, 'notice-undo')!.click()
    await settle()
    const types = new Set(w.sent.map(([type]) => type))
    for (const type of types) expect(['conn.status', 'feed.get', 'library.get', 'channel.get', 'state.get', 'prefs.get', ...BAR_ACTIONS], type).toContain(type)
  })
})
