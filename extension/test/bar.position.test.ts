// Where the HermesTube bar is mounted (`BrowserPrefs.bar_position`): `left` inside YouTube's guide (as before),
// `right` as an own dock on the right edge, `off` = nothing injected. One content (tabs, folder tree, video pane),
// three mounts; the mount follows the preference without a page reload, there is only ever one bar, and with `off`
// nothing the page does can bring the bar back.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { BarPosition, BrowserPrefs, Envelope, ExtState } from '../../shared/api-types'
import { STORAGE_KEYS } from '../../shared/ext-messages'
import { createSidebarModule } from '../src/content/sidebar/index'
import type { ContentContext, ContentStateListener } from '../src/lib/content'
import { TAKEOVER_EVENT, startContent } from '../src/lib/content'
import { setLanguage, t } from '../src/lib/i18n'
import { BROWSER_PREFS_DEFAULTS } from '../src/lib/bar'
import { EXT_STATE_EXAMPLE } from './contract-examples'
import { chromeFake } from './setup-chrome'

// ------------------------------------------------------------------ a small saved guide (signed in)

const entry = (href: string, title: string, avatar = false) =>
  `<ytd-guide-entry-renderer><a id="endpoint" href="${href}" title="${title}"><tp-yt-paper-item><yt-icon class="guide-icon"${avatar ? ' hidden=""' : ''}></yt-icon><yt-img-shadow${avatar ? '' : ' hidden=""'}></yt-img-shadow><yt-formatted-string class="title">${title}</yt-formatted-string></tp-yt-paper-item></a></ytd-guide-entry-renderer>`
const section = (id: string, items: string) => `<ytd-guide-section-renderer data-test="${id}"><h3 hidden=""></h3><div id="items">${items}</div></ytd-guide-section-renderer>`
const mini = (href: string, title: string) => `<ytd-mini-guide-entry-renderer><a id="endpoint" href="${href}" title="${title}"><span class="title">${title}</span></a></ytd-mini-guide-entry-renderer>`
const GUIDE = `<ytd-app guide-persistent-and-visible=""><div id="masthead-container"></div><tp-yt-app-drawer id="guide" opened="" persistent=""><div id="contentContainer"><ytd-guide-renderer><div id="sections">${
  section('home', entry('/', 'Home') + entry('/feed/subscriptions', 'Subscriptions')) +
  section('you', entry('/feed/you', 'You')) +
  section('subs', entry('/feed/channels', 'Subscriptions') + entry('/@veritasium', 'Veritasium', true))
}</div></ytd-guide-renderer></div></tp-yt-app-drawer><ytd-mini-guide-renderer mini-guide-visible=""><div id="items">${
  mini('/', 'Home') + mini('/feed/subscriptions', 'Subscriptions') + mini('/feed/you', 'You')
}</div></ytd-mini-guide-renderer><div id="page-manager"><p id="plain">page text</p></div></ytd-app>`

// ------------------------------------------------------------------ world

const prefs = (bar_position: BarPosition, over: Partial<BrowserPrefs> = {}): BrowserPrefs => ({ ...BROWSER_PREFS_DEFAULTS, bar_position, updated_at: 1762700000, ...over })

const stateWith = (p: BrowserPrefs | undefined, over: Partial<ExtState> = {}): ExtState => {
  const s: ExtState = {
    ...EXT_STATE_EXAMPLE,
    language: 'en',
    new_total: 7,
    tabs: [{ tab_id: 'all-new', name: 'Tudo novo', count: 7, icon: null }],
    folders: [
      { folder_id: 'f_tech', name: 'Tech', count: 5, parent_id: null, favorite: true, sort: 0 },
      { folder_id: 'f_music', name: 'Music', count: 2, parent_id: null, favorite: false, sort: 1 }
    ],
    ...over
  }
  if (p) s.prefs = p
  else delete s.prefs
  return s
}

type Handler = (payload: unknown) => Envelope<unknown> | Promise<Envelope<unknown>>
const okEnv = <T>(data: T): Envelope<T> => ({ ok: true, data }) as Envelope<T>

interface World {
  ctx: ContentContext
  sent: Array<[string, unknown]>
  emit(s: ExtState | null): void
  roots: Record<string, ShadowRoot>
  mod: ReturnType<typeof createSidebarModule>
}

function world(state: ExtState, handlers: Record<string, Handler> = {}, opts: { doc?: Document } = {}): World {
  const listeners = new Set<ContentStateListener>()
  const sent: Array<[string, unknown]> = []
  const roots: Record<string, ShadowRoot> = {}
  const all: Record<string, Handler> = {
    'conn.status': () => okEnv({ state: 'connected', port: 47615, device_id: 'dev_1', last_ok_at: null, error: null }),
    'feed.get': () => okEnv({ items: [], next_cursor: null, counts: { total: 0, new: 0 } }),
    'prefs.get': () => okEnv(state.prefs ?? BROWSER_PREFS_DEFAULTS),
    ...handlers
  }
  const ctx: ContentContext = {
    url: new URL('https://www.youtube.com/'),
    state,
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
  const mod = createSidebarModule({ doc: opts.doc, inspect: (kind, root) => (roots[kind] = root), url: () => new URL('https://www.youtube.com/') })
  return {
    ctx,
    sent,
    roots,
    mod,
    emit(s) {
      for (const cb of [...listeners]) cb(s)
    }
  }
}

const settle = async () => {
  for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0))
  await chromeFake().flush()
}

const OURS = 'tube-guide-section, tube-guide-mini, tube-guide-panel, tube-dock'
const ours = (doc: Document = document) => [...doc.querySelectorAll(OURS)].map((el) => el.tagName.toLowerCase())

const NATIVE = 'ytd-guide-section-renderer, ytd-guide-entry-renderer, ytd-mini-guide-entry-renderer, #page-manager, #plain'
const snapshot = () => [...document.querySelectorAll(NATIVE)].map((el) => ({ el, parent: el.parentElement, next: el.nextElementSibling, hidden: el.getAttribute('hidden'), style: el.getAttribute('style') }))

const pageErrors: string[] = []
const onError = (e: ErrorEvent) => pageErrors.push(String(e.message || e.error))
const onRejection = (e: PromiseRejectionEvent) => pageErrors.push(String(e.reason))

let live: World[] = []
async function go(state: ExtState, handlers?: Record<string, Handler>): Promise<World> {
  document.body.innerHTML = GUIDE
  const w = world(state, handlers)
  live.push(w)
  await w.mod.start(w.ctx)
  await settle()
  return w
}

beforeEach(() => {
  setLanguage('en')
  pageErrors.length = 0
  window.addEventListener('error', onError)
  window.addEventListener('unhandledrejection', onRejection)
})

afterEach(() => {
  for (const w of live) w.mod.stop()
  live = []
  window.removeEventListener('error', onError)
  window.removeEventListener('unhandledrejection', onRejection)
  document.body.innerHTML = ''
})

// ------------------------------------------------------------------ the three mounts

describe('bar position', () => {
  it('no prefs in the state (older plugin) = left: the section in the guide, as before', async () => {
    const w = await go(stateWith(undefined))
    expect(ours()).toEqual(['tube-guide-section', 'tube-guide-mini'])
    expect(document.querySelector('tube-guide-section')!.nextElementSibling).toBe(document.querySelector('[data-test="subs"]'))
    expect(w.roots.section.textContent).toContain('HermesTube')
  })

  it('right: one own dock in a closed Shadow DOM, nothing in the guide, no native entry touched', async () => {
    document.body.innerHTML = GUIDE
    const before = snapshot()
    const w = world(stateWith(prefs('right')))
    live.push(w)
    await w.mod.start(w.ctx)
    await settle()
    expect(ours()).toEqual(['tube-dock'])
    const dock = document.querySelector('tube-dock')!
    expect(dock.parentElement).toBe(document.body)
    expect(dock.shadowRoot).toBeNull() // closed
    expect(w.roots.dock).toBeTruthy()
    expect(w.roots.dock.textContent).toContain('7') // the total on the handle
    expect(document.querySelector('#guide tube-guide-section, ytd-mini-guide-renderer tube-guide-mini')).toBeNull()
    // over the page: the dock does not push or restyle anything of YouTube
    expect(snapshot()).toEqual(before)
    expect(document.body.getAttribute('style')).toBeNull()
    expect(document.documentElement.getAttribute('style')).toBeNull()
  })

  it('off: nothing is injected', async () => {
    const w = await go(stateWith(prefs('off')))
    expect(ours()).toEqual([])
    expect(Object.keys(w.roots)).toEqual([])
    expect(document.querySelector('#guide')!.innerHTML).not.toContain('tube')
  })

  it('switches mount without a reload: left → right → off → left, always one bar', async () => {
    const w = await go(stateWith(prefs('left')))
    expect(ours()).toEqual(['tube-guide-section', 'tube-guide-mini'])
    w.emit(stateWith(prefs('right', { updated_at: 1762700100 })))
    await settle()
    expect(ours()).toEqual(['tube-dock'])
    w.emit(stateWith(prefs('off', { updated_at: 1762700200 })))
    await settle()
    expect(ours()).toEqual([])
    w.emit(stateWith(prefs('left', { updated_at: 1762700300 })))
    await settle()
    expect(ours()).toEqual(['tube-guide-section', 'tube-guide-mini'])
    expect(pageErrors).toEqual([])
  })

  it('an open video pane closes when the bar moves', async () => {
    const w = await go(stateWith(prefs('left')))
    ;(w.roots.section.querySelector('[data-key="f:f_tech"]') as HTMLElement).click()
    await settle()
    expect(document.querySelector('tube-guide-panel')).not.toBeNull()
    w.emit(stateWith(prefs('right', { updated_at: 1762700100 })))
    await settle()
    expect(ours()).toEqual(['tube-dock'])
  })

  it('a change made in Hermes arrives at once when the tab gets focus (prefs.get with refresh)', async () => {
    let server = prefs('left')
    const w = await go(stateWith(prefs('left')), { 'prefs.get': () => okEnv(server) })
    server = prefs('right', { updated_at: 1762700500 })
    window.dispatchEvent(new Event('focus'))
    await settle()
    expect(w.sent.some(([type, p]) => type === 'prefs.get' && (p as { refresh?: boolean }).refresh === true)).toBe(true)
    expect(ours()).toEqual(['tube-dock'])
  })

  it('focus checks are spaced out (no request storm when the page fires focus events)', async () => {
    const w = await go(stateWith(prefs('left')))
    for (let i = 0; i < 10; i++) window.dispatchEvent(new Event('focus'))
    await settle()
    expect(w.sent.filter(([type]) => type === 'prefs.get').length).toBeLessThanOrEqual(1)
  })

  it('an older state never undoes a newer preference (updated_at decides)', async () => {
    const w = await go(stateWith(prefs('right', { updated_at: 1762700500 })))
    w.emit(stateWith(prefs('left', { updated_at: 1762700100 })))
    await settle()
    expect(ours()).toEqual(['tube-dock'])
  })
})

// ------------------------------------------------------------------ off is off

describe('off: the page cannot turn the bar back on', () => {
  it('navigation, focus, takeover, forged keys and messages from the page leave nothing behind', async () => {
    const w = await go(stateWith(prefs('off')))
    document.dispatchEvent(new Event('yt-navigate-finish'))
    window.dispatchEvent(new Event('focus'))
    document.dispatchEvent(new Event('visibilitychange'))
    document.dispatchEvent(new CustomEvent(TAKEOVER_EVENT))
    for (const k of ['y', 'Y', 'Escape']) document.dispatchEvent(new KeyboardEvent('keydown', { key: k, altKey: true, shiftKey: true, bubbles: true }))
    window.postMessage({ type: 'bar.toggle' }, '*')
    document.body.insertAdjacentHTML('beforeend', '<tube-dock data-tube-gen="1"></tube-dock>')
    await settle()
    expect(document.querySelectorAll('tube-guide-section, tube-guide-mini, tube-guide-panel')).toHaveLength(0)
    // a host forged by the page stays the page's: ours never attaches a Shadow root to it, nor renders into it
    expect(Object.keys(w.roots)).toEqual([])
    expect(pageErrors).toEqual([])
  })

  it('with the real runtime: off in the state cache = the module is not even attached', async () => {
    document.body.innerHTML = GUIDE
    await chrome.storage.local.set({ [STORAGE_KEYS.stateCache]: { state: stateWith(prefs('off')), fetched_at: 1 } })
    const rt = await startContent({ modules: [createSidebarModule()], url: () => new URL('https://www.youtube.com/') })
    await settle()
    expect(rt.active()).not.toContain('content/sidebar')
    document.dispatchEvent(new Event('yt-navigate-finish'))
    await settle()
    expect(ours()).toEqual([])
    // Hermes turns it back on: the cache changes, the bar comes back without a reload
    await chrome.storage.local.set({ [STORAGE_KEYS.stateCache]: { state: stateWith(prefs('right', { updated_at: 1762700900 })), fetched_at: 2 } })
    await settle()
    expect(rt.active()).toContain('content/sidebar')
    expect(ours()).toEqual(['tube-dock'])
    rt.dispose()
    await settle()
    expect(ours()).toEqual([])
  })
})

// ------------------------------------------------------------------ one bar, whatever happens

describe('one bar after a reload of the extension', () => {
  it('right: a dock left by an older copy is removed; the new dock is the only one', async () => {
    document.body.innerHTML = GUIDE
    const stale = document.createElement('tube-dock')
    document.body.append(stale)
    const w = world(stateWith(prefs('right')))
    live.push(w)
    await w.mod.start(w.ctx)
    await settle()
    expect(document.querySelectorAll('tube-dock')).toHaveLength(1)
    expect(stale.isConnected).toBe(false)
  })

  it('right: two live copies, the newer one wins', async () => {
    document.body.innerHTML = GUIDE
    const older = world(stateWith(prefs('right')))
    live.push(older)
    await older.mod.start(older.ctx)
    await settle()
    const newer = world(stateWith(prefs('right')))
    live.push(newer)
    await newer.mod.start(newer.ctx)
    await settle()
    older.emit(stateWith(prefs('right', { updated_at: 1762700200 }))) // the older copy wakes up
    await settle()
    expect(document.querySelectorAll('tube-dock')).toHaveLength(1)
    expect(newer.roots.dock.host.isConnected).toBe(true)
    expect(older.roots.dock.host.isConnected).toBe(false)
  })

  it('the takeover of a new content script removes the dock of the old one', async () => {
    document.body.innerHTML = GUIDE
    await chrome.storage.local.set({ [STORAGE_KEYS.stateCache]: { state: stateWith(prefs('right')), fetched_at: 1 } })
    const url = () => new URL('https://www.youtube.com/')
    // the older copy: its extension was reloaded (orphaned), so it yields to the takeover
    await startContent({ modules: [createSidebarModule()], url, orphaned: () => true })
    await settle()
    expect(document.querySelectorAll('tube-dock')).toHaveLength(1)
    const fresh = await startContent({ modules: [createSidebarModule()], url })
    await settle()
    expect(document.querySelectorAll('tube-dock')).toHaveLength(1)
    fresh.dispose()
    await settle()
    expect(document.querySelectorAll('tube-dock')).toHaveLength(0)
  })
})

// ------------------------------------------------------------------ silent failure

describe('errors stay inside', () => {
  it('right: an internal error removes the dock silently; the page carries on', async () => {
    const w = await go(stateWith(prefs('right')))
    w.ctx.send = (() => {
      throw new Error('send broke')
    }) as unknown as ContentContext['send']
    ;(w.roots.dock.querySelector('[data-part="handle"]') as HTMLElement).click()
    await settle()
    ;(w.roots.dock.querySelector('[data-key="f:f_tech"]') as HTMLElement | null)?.click()
    await settle()
    expect(pageErrors).toEqual([])
    expect(ours()).toEqual([])
    expect(document.querySelector('#plain')!.textContent).toBe('page text')
  })

  it('a broken preference value falls back to the default mount instead of failing', async () => {
    const w = await go(stateWith({ ...prefs('left'), bar_position: 'sideways' as BarPosition }))
    expect(ours()).toEqual(['tube-guide-section', 'tube-guide-mini'])
    expect(w.roots.section.textContent).toContain(t('sidebar', 'title'))
  })
})
