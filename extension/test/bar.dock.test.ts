// The right-hand dock (`bar_position: right`): an own element fixed to the right edge, over the page. Collapsed it is
// a thin tab with the total of new videos; open it is the bar. It starts collapsed on a video page, disappears in
// full screen, keeps its tab off the player, closes with Escape and on a click outside, and opens and closes from the
// keyboard shortcut (a message from the service worker). jsdom has no layout: the geometry is tested on the pure
// function that places the tab, with the boxes a real page has.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { BarPosition, BrowserPrefs, Envelope, ExtState } from '../../shared/api-types'
import { STORAGE_KEYS } from '../../shared/ext-messages'
import { DOCK, dockWidth, handleTop, isFullscreen, isVideoPage } from '../src/content/sidebar/dock-layout'
import { createSidebarModule } from '../src/content/sidebar/index'
import { BAR_TOGGLE_MESSAGE } from '../src/lib/bar'
import type { ContentContext, ContentStateListener } from '../src/lib/content'
import { setLanguage, t } from '../src/lib/i18n'
import { BROWSER_PREFS_DEFAULTS } from '../src/lib/bar'
import { EXT_STATE_EXAMPLE } from './contract-examples'
import { FAKE_EXTENSION_ID, chromeFake } from './setup-chrome'

const WATCH = `<ytd-app><div id="masthead-container"></div><ytd-watch-flexy><div id="player"><div id="movie_player"></div></div></ytd-watch-flexy><div id="page-manager"><p id="plain">page text</p><a id="outside" href="/x">outside</a></div></ytd-app>`

const prefs = (bar_position: BarPosition, over: Partial<BrowserPrefs> = {}): BrowserPrefs => ({ ...BROWSER_PREFS_DEFAULTS, bar_position, updated_at: 1762700000, ...over })
const stateWith = (p: BrowserPrefs): ExtState => ({
  ...EXT_STATE_EXAMPLE,
  language: 'en',
  new_total: 9,
  tabs: [{ tab_id: 'all-new', name: 'Tudo novo', count: 9, icon: null }],
  folders: [
    { folder_id: 'f_tech', name: 'Tech', count: 9, parent_id: null, favorite: true, sort: 0 },
    { folder_id: 'f_music', name: 'Music', count: 0, parent_id: null, favorite: false, sort: 1 }
  ],
  prefs: p
})

const okEnv = <T>(data: T): Envelope<T> => ({ ok: true, data }) as Envelope<T>

interface World {
  ctx: ContentContext
  sent: Array<[string, unknown]>
  roots: Record<string, ShadowRoot>
  mod: ReturnType<typeof createSidebarModule>
  emit(s: ExtState): void
  setUrl(u: string): void
}

function world(state: ExtState, url = 'https://www.youtube.com/'): World {
  const listeners = new Set<ContentStateListener>()
  const sent: Array<[string, unknown]> = []
  const roots: Record<string, ShadowRoot> = {}
  let current = new URL(url)
  const ctx: ContentContext = {
    url: current,
    state,
    send: (async (type: string, payload: unknown) => {
      sent.push([type, payload])
      if (type === 'conn.status') return okEnv({ state: 'connected', port: 47615, device_id: 'dev_1', last_ok_at: null, error: null })
      if (type === 'feed.get') return okEnv({ items: [], next_cursor: null, counts: { total: 0, new: 0 } })
      if (type === 'prefs.get') return okEnv(state.prefs)
      return okEnv(null)
    }) as ContentContext['send'],
    t,
    onState(cb) {
      listeners.add(cb)
      return () => listeners.delete(cb)
    }
  }
  const mod = createSidebarModule({ inspect: (kind, root) => (roots[kind] = root), url: () => current, trusted: () => true })
  return {
    ctx,
    sent,
    roots,
    mod,
    emit(s) {
      for (const cb of [...listeners]) cb(s)
    },
    setUrl(u) {
      current = new URL(u)
    }
  }
}

const settle = async () => {
  for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0))
  await chromeFake().flush()
}

let live: World[] = []
async function go(opts: { url?: string; ui?: Record<string, unknown>; position?: BarPosition } = {}): Promise<World> {
  document.body.innerHTML = WATCH
  if (opts.ui) await chrome.storage.local.set({ [STORAGE_KEYS.barUi]: opts.ui })
  const w = world(stateWith(prefs(opts.position ?? 'right')), opts.url)
  live.push(w)
  await w.mod.start(w.ctx)
  await settle()
  return w
}

const host = () => document.querySelector<HTMLElement>('tube-dock')
const part = (w: World, name: string) => w.roots.dock?.querySelector<HTMLElement>(`[data-part="${name}"]`) ?? null
const isOpen = (w: World) => part(w, 'dock-body') !== null
const rows = (w: World) => [...(w.roots.dock?.querySelectorAll<HTMLElement>('[role="treeitem"]') ?? [])]

function key(target: Element, k: string, opts: KeyboardEventInit = {}): void {
  target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, composed: true, cancelable: true, ...opts }))
}
function press(el: Element | null): void {
  if (!el) throw new Error('missing element')
  el.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, composed: true }))
  el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, composed: true }))
  ;(el as HTMLElement).click()
}

function shortcut(sender: Partial<chrome.runtime.MessageSender> = { id: FAKE_EXTENSION_ID }): void {
  chromeFake().events.message.emit({ type: BAR_TOGGLE_MESSAGE }, sender as chrome.runtime.MessageSender, () => undefined)
}

let fullscreen: Element | null = null
beforeEach(() => {
  setLanguage('en')
  fullscreen = null
  Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => fullscreen })
  document.documentElement.removeAttribute('dark')
})
afterEach(() => {
  for (const w of live) w.mod.stop()
  live = []
  document.body.innerHTML = ''
})

// ------------------------------------------------------------------ open and closed

describe('dock: collapsed and open', () => {
  it('collapsed: a thin tab on the edge with the total of new videos', async () => {
    const w = await go()
    expect(isOpen(w)).toBe(false)
    const handle = part(w, 'handle')!
    expect(handle.tagName).toBe('BUTTON')
    expect(handle.textContent).toContain('9')
    expect(handle.getAttribute('aria-expanded')).toBe('false')
    expect(handle.getAttribute('aria-label')).toContain('HermesTube')
    expect(rows(w)).toEqual([])
  })

  it('the tab opens the bar (tabs, folders, header with the gear) and the focus goes to the first row', async () => {
    const w = await go()
    press(part(w, 'handle'))
    await settle()
    expect(isOpen(w)).toBe(true)
    expect(rows(w).map((r) => r.getAttribute('data-key'))).toEqual(['t:all-new', 'f:f_tech', 'f:f_music'])
    expect(part(w, 'gear')).not.toBeNull()
    expect(w.roots.dock.activeElement).toBe(rows(w)[0])
    expect((chromeFake().storage.get(STORAGE_KEYS.barUi) as { dock_open?: boolean }).dock_open).toBe(true)
  })

  it('Escape closes it and the focus goes back to the tab', async () => {
    const w = await go()
    press(part(w, 'handle'))
    await settle()
    key(rows(w)[0], 'Escape')
    await settle()
    expect(isOpen(w)).toBe(false)
    expect(w.roots.dock.activeElement).toBe(part(w, 'handle'))
  })

  it('a click outside closes it; a click inside does not', async () => {
    const w = await go()
    press(part(w, 'handle'))
    await settle()
    press(w.roots.dock.querySelector('.head'))
    await settle()
    expect(isOpen(w)).toBe(true)
    press(document.querySelector('#plain'))
    await settle()
    expect(isOpen(w)).toBe(false)
  })

  it('the close button closes it', async () => {
    const w = await go()
    press(part(w, 'handle'))
    await settle()
    press(part(w, 'close-bar'))
    await settle()
    expect(isOpen(w)).toBe(false)
    expect(part(w, 'close-bar')).toBeNull()
  })

  it('a folder opens the video pane on the dock side; the pane counts as inside', async () => {
    const w = await go()
    press(part(w, 'handle'))
    await settle()
    press(w.roots.dock.querySelector('[data-key="f:f_tech"]'))
    await settle()
    const pane = w.roots.panel.querySelector<HTMLElement>('[data-part="panel"]')!
    expect(pane.hidden).toBe(false)
    expect(pane.getAttribute('data-side')).toBe('right')
    press(pane.querySelector('[data-part="heading"]'))
    await settle()
    expect(isOpen(w)).toBe(true)
    press(document.querySelector('#plain'))
    await settle()
    expect(isOpen(w)).toBe(false)
    expect(pane.hidden).toBe(true)
  })

  it('remembers open on other pages, but a video page always starts collapsed', async () => {
    const home = await go({ ui: { collapsed: false, dock_open: true } })
    expect(isOpen(home)).toBe(true)
    home.mod.stop()
    const watch = await go({ url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', ui: { collapsed: false, dock_open: true } })
    expect(isOpen(watch)).toBe(false)
  })

  it('moving to a video page (SPA navigation) collapses it', async () => {
    const w = await go({ ui: { collapsed: false, dock_open: true } })
    expect(isOpen(w)).toBe(true)
    w.setUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ')
    document.dispatchEvent(new Event('yt-navigate-finish'))
    await settle()
    expect(isOpen(w)).toBe(false)
  })

  it('follows YouTube light and dark', async () => {
    await go()
    expect(host()!.getAttribute('data-theme')).toBe('light')
    document.documentElement.setAttribute('dark', 'true')
    await settle()
    expect(host()!.getAttribute('data-theme')).toBe('dark')
  })

  it('keys inside the dock do not reach YouTube shortcuts', async () => {
    const w = await go()
    press(part(w, 'handle'))
    await settle()
    const seen: string[] = []
    const spy = (e: KeyboardEvent) => seen.push(e.key)
    document.addEventListener('keydown', spy)
    key(rows(w)[0], 'k')
    key(rows(w)[0], 'f')
    document.removeEventListener('keydown', spy)
    expect(seen).toEqual([])
  })
})

// ------------------------------------------------------------------ full screen

describe('dock: full screen', () => {
  it('disappears in full screen (browser) and comes back after', async () => {
    const w = await go({ ui: { collapsed: false, dock_open: true } })
    fullscreen = document.querySelector('#movie_player')
    document.dispatchEvent(new Event('fullscreenchange'))
    await settle()
    expect(host()!.hasAttribute('hidden')).toBe(true)
    expect(isFullscreen(document)).toBe(true)
    fullscreen = null
    document.dispatchEvent(new Event('fullscreenchange'))
    await settle()
    expect(host()!.hasAttribute('hidden')).toBe(false)
    expect(part(w, 'handle') ?? part(w, 'dock-body')).not.toBeNull()
  })

  it("YouTube's own full screen flag hides it too", async () => {
    await go()
    document.querySelector('ytd-watch-flexy')!.setAttribute('fullscreen', '')
    await settle()
    expect(host()!.hasAttribute('hidden')).toBe(true)
    document.querySelector('ytd-watch-flexy')!.removeAttribute('fullscreen')
    await settle()
    expect(host()!.hasAttribute('hidden')).toBe(false)
  })
})

// ------------------------------------------------------------------ geometry (one place, pure)

describe('dock geometry', () => {
  const view = { width: 1440, height: 900 }
  const masthead = 56

  it('video pages', () => {
    expect(isVideoPage(new URL('https://www.youtube.com/watch?v=dQw4w9WgXcQ'))).toBe(true)
    expect(isVideoPage(new URL('https://www.youtube.com/shorts/dQw4w9WgXcQ'))).toBe(true)
    expect(isVideoPage(new URL('https://www.youtube.com/live/dQw4w9WgXcQ'))).toBe(true)
    expect(isVideoPage(new URL('https://www.youtube.com/'))).toBe(false)
    expect(isVideoPage(new URL('https://www.youtube.com/@veritasium'))).toBe(false)
  })

  it('home (no player): the tab sits mid-height on the edge', () => {
    expect(handleTop(view, masthead, null)).toBe(Math.round(view.height / 2 - DOCK.handleH / 2))
  })

  it('video page, default layout: the player is in the left column, the tab does not touch it', () => {
    const player = { top: 80, bottom: 620, left: 24, right: 1000 }
    const top = handleTop(view, masthead, player)
    expect(top).toBe(Math.round(view.height / 2 - DOCK.handleH / 2))
  })

  it('theater mode (player across the whole width): the tab goes below the player, off its controls', () => {
    const player = { top: 56, bottom: 760, left: 0, right: 1440 }
    const top = handleTop(view, masthead, player)
    expect(top).toBeGreaterThanOrEqual(player.bottom)
    expect(top + DOCK.handleH).toBeLessThanOrEqual(view.height)
  })

  it('narrow window: player at full width, room below it', () => {
    const narrow = { width: 640, height: 900 }
    const player = { top: 56, bottom: 416, left: 0, right: 640 }
    expect(handleTop(narrow, masthead, player)).toBeGreaterThanOrEqual(player.bottom)
  })

  it('player down to the bottom of the window: the tab goes to the top corner, never over the controls at the bottom', () => {
    const player = { top: 56, bottom: 900, left: 0, right: 1440 }
    const top = handleTop(view, masthead, player)
    expect(top).toBeGreaterThanOrEqual(masthead)
    expect(top + DOCK.handleH).toBeLessThan(player.bottom - 64)
  })

  it('open width never covers the whole window', () => {
    expect(dockWidth(1440)).toBe(DOCK.width)
    expect(dockWidth(360)).toBeLessThan(360)
    expect(dockWidth(360)).toBeGreaterThan(200)
  })
})

// ------------------------------------------------------------------ keyboard shortcut (message from the service worker)

describe('keyboard shortcut', () => {
  it('right: opens and collapses the dock', async () => {
    const w = await go()
    shortcut()
    await settle()
    expect(isOpen(w)).toBe(true)
    shortcut()
    await settle()
    expect(isOpen(w)).toBe(false)
  })

  it('left: collapses and opens the block', async () => {
    document.body.innerHTML = `<ytd-app><tp-yt-app-drawer id="guide" opened="" persistent=""><div id="contentContainer"><ytd-guide-renderer><div id="sections"><ytd-guide-section-renderer><div id="items"></div></ytd-guide-section-renderer></div></ytd-guide-renderer></div></tp-yt-app-drawer></ytd-app>`
    const w = world(stateWith(prefs('left')))
    live.push(w)
    await w.mod.start(w.ctx)
    await settle()
    expect(w.roots.section.querySelector('[data-part="collapse"]')!.getAttribute('aria-expanded')).toBe('true')
    shortcut()
    await settle()
    expect(w.roots.section.querySelector('[data-part="collapse"]')!.getAttribute('aria-expanded')).toBe('false')
  })

  it('off: the shortcut does not bring the bar back', async () => {
    await go({ position: 'off' })
    shortcut()
    await settle()
    expect(document.querySelectorAll('tube-dock, tube-guide-section')).toHaveLength(0)
  })

  it('only the service worker of this extension can send it (not another extension, not another tab)', async () => {
    const w = await go()
    shortcut({ id: 'someotherextensionidxxxxxxxxxxxx' })
    shortcut({ id: FAKE_EXTENSION_ID, tab: { id: 7 } as chrome.tabs.Tab })
    await settle()
    expect(isOpen(w)).toBe(false)
  })

  it('stops listening when the bar stops', async () => {
    const w = await go()
    const before = chromeFake().events.message.listeners.length
    w.mod.stop()
    expect(chromeFake().events.message.listeners.length).toBe(before - 1)
  })
})
