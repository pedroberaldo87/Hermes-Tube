// The bar's own controls: the whole HermesTube block collapses to its header line (left mode, remembered in this
// browser for every tab), the gear opens the bar settings (position, only favorites) that write through the
// background, and "only favorites" narrows the bar to the favorite folders and the Favorites tab.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { BrowserPrefs, Envelope, ExtState } from '../../shared/api-types'
import { STORAGE_KEYS } from '../../shared/ext-messages'
import { createSidebarModule } from '../src/content/sidebar/index'
import { favoritesView, normalizeState } from '../src/content/sidebar/model'
import type { ContentContext, ContentStateListener } from '../src/lib/content'
import { catalog, setLanguage, t } from '../src/lib/i18n'
import { BROWSER_PREFS_DEFAULTS } from '../src/lib/bar'
import { EXT_STATE_EXAMPLE } from './contract-examples'
import { chromeFake } from './setup-chrome'

const entry = (href: string, title: string, avatar = false) =>
  `<ytd-guide-entry-renderer><a id="endpoint" href="${href}" title="${title}"><tp-yt-paper-item><yt-icon class="guide-icon"${avatar ? ' hidden=""' : ''}></yt-icon><yt-img-shadow${avatar ? '' : ' hidden=""'}></yt-img-shadow><yt-formatted-string class="title">${title}</yt-formatted-string></tp-yt-paper-item></a></ytd-guide-entry-renderer>`
const section = (id: string, items: string) => `<ytd-guide-section-renderer data-test="${id}"><h3 hidden=""></h3><div id="items">${items}</div></ytd-guide-section-renderer>`
const GUIDE = `<ytd-app guide-persistent-and-visible=""><tp-yt-app-drawer id="guide" opened="" persistent=""><div id="contentContainer"><ytd-guide-renderer><div id="sections">${
  section('home', entry('/', 'Home') + entry('/feed/subscriptions', 'Subscriptions')) +
  section('you', entry('/feed/you', 'You')) +
  section('subs', entry('/feed/channels', 'Subscriptions') + entry('/@veritasium', 'Veritasium', true))
}</div></ytd-guide-renderer></div></tp-yt-app-drawer><div id="page-manager"><p id="plain">page text</p></div></ytd-app>`

const FOLDERS: ExtState['folders'] = [
  { folder_id: 'f_tech', name: 'Tech', count: 6, parent_id: null, favorite: true, sort: 0 },
  { folder_id: 'f_rust', name: 'Rust', count: 4, parent_id: 'f_tech', favorite: false, sort: 0 },
  { folder_id: 'f_music', name: 'Music', count: 3, parent_id: null, favorite: false, sort: 1 },
  { folder_id: 'f_jazz', name: 'Jazz', count: 2, parent_id: 'f_music', favorite: true, sort: 0 },
  { folder_id: 'f_news', name: 'News', count: 5, parent_id: null, favorite: false, sort: 2 }
]

const prefsOf = (over: Partial<BrowserPrefs> = {}): BrowserPrefs => ({ ...BROWSER_PREFS_DEFAULTS, updated_at: 1762700000, ...over })

const stateWith = (over: Partial<ExtState> = {}, p: Partial<BrowserPrefs> = {}): ExtState => ({
  ...EXT_STATE_EXAMPLE,
  language: 'en',
  new_total: 14,
  tabs: [
    { tab_id: 'all-new', name: 'Tudo novo', count: 14, icon: null },
    { tab_id: 'favorites', name: 'Favoritos', count: 3, icon: null },
    { tab_id: 'later', name: 'Later', count: 1, icon: null }
  ],
  folders: FOLDERS,
  prefs: prefsOf(p),
  ...over
})

type Handler = (payload: unknown) => Envelope<unknown> | Promise<Envelope<unknown>>
const okEnv = <T>(data: T): Envelope<T> => ({ ok: true, data }) as Envelope<T>

interface World {
  ctx: ContentContext
  sent: Array<[string, unknown]>
  emit(s: ExtState): void
  roots: Record<string, ShadowRoot>
  mod: ReturnType<typeof createSidebarModule>
}

function world(state: ExtState, handlers: Record<string, Handler> = {}, opts: { doc?: Document; trusted?: boolean } = {}): World {
  const listeners = new Set<ContentStateListener>()
  const sent: Array<[string, unknown]> = []
  const roots: Record<string, ShadowRoot> = {}
  const all: Record<string, Handler> = {
    'conn.status': () => okEnv({ state: 'connected', port: 47615, device_id: 'dev_1', last_ok_at: null, error: null }),
    'feed.get': () => okEnv({ items: [], next_cursor: null, counts: { total: 0, new: 0 } }),
    'prefs.set': (p) => okEnv({ ...(state.prefs ?? BROWSER_PREFS_DEFAULTS), ...(p as object), updated_at: 1762709999 }),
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
  const mod = createSidebarModule({
    doc: opts.doc,
    inspect: (kind, root) => (roots[kind] = root),
    url: () => new URL('https://www.youtube.com/'),
    trusted: opts.trusted === false ? undefined : () => true
  })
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

let live: World[] = []
async function go(state: ExtState = stateWith(), handlers?: Record<string, Handler>, opts: { doc?: Document; trusted?: boolean } = {}): Promise<World> {
  const doc = opts.doc ?? document
  doc.body.innerHTML = GUIDE
  const w = world(state, handlers, opts)
  live.push(w)
  await w.mod.start(w.ctx)
  await settle()
  return w
}

const part = (w: World, name: string) => w.roots.section.querySelector<HTMLElement>(`[data-part="${name}"]`)
const keys = (w: World) => [...w.roots.section.querySelectorAll('[role="treeitem"]')].map((r) => r.getAttribute('data-key'))
const total = (w: World) => part(w, 'total')?.textContent ?? null
/** A click with the mouse (a click from the keyboard has `detail` 0). */
const mouse = (el: HTMLElement) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true, detail: 1 }))

beforeEach(() => setLanguage('en'))
afterEach(() => {
  for (const w of live) w.mod.stop()
  live = []
  document.body.innerHTML = ''
})

// ------------------------------------------------------------------ collapse the whole block

describe('left: collapse the whole block', () => {
  it('a click on the header collapses to the header line with the total; another click opens it', async () => {
    const w = await go()
    const toggle = part(w, 'collapse')!
    expect(toggle.tagName).toBe('BUTTON')
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    expect(keys(w).length).toBeGreaterThan(0)
    toggle.click()
    await settle()
    expect(part(w, 'collapse')!.getAttribute('aria-expanded')).toBe('false')
    expect(keys(w)).toEqual([])
    expect(total(w)).toBe('14')
    expect(w.roots.section.textContent).toContain('HermesTube')
    // anywhere on the header line works too (not only the title)
    w.roots.section.querySelector<HTMLElement>('.head')!.click()
    await settle()
    expect(keys(w).length).toBeGreaterThan(0)
  })

  it('remembered in chrome.storage.local; another page load starts collapsed', async () => {
    const w = await go()
    part(w, 'collapse')!.click()
    await settle()
    expect((chromeFake().storage.get(STORAGE_KEYS.barUi) as { collapsed?: boolean }).collapsed).toBe(true)
    w.mod.stop()
    const again = await go()
    expect(keys(again)).toEqual([])
    expect(part(again, 'collapse')!.getAttribute('aria-expanded')).toBe('false')
  })

  it('every open tab follows (storage change), without a reload', async () => {
    const otherDoc = document.implementation.createHTMLDocument('other tab')
    const a = await go()
    const b = await go(stateWith(), undefined, { doc: otherDoc })
    part(a, 'collapse')!.click()
    await settle()
    expect(keys(b)).toEqual([])
    part(b, 'collapse')!.click()
    await settle()
    expect(keys(a).length).toBeGreaterThan(0)
  })

  it('collapsing closes the video pane', async () => {
    const w = await go()
    w.roots.section.querySelector<HTMLElement>('[data-key="f:f_tech"]')!.click()
    await settle()
    expect(w.roots.panel.querySelector('[data-part="panel"]')!.hasAttribute('hidden')).toBe(false)
    part(w, 'collapse')!.click()
    await settle()
    expect(w.roots.panel.querySelector('[data-part="panel"]')!.hasAttribute('hidden')).toBe(true)
  })

  it('no native entry is removed, hidden or reordered by collapsing', async () => {
    document.body.innerHTML = GUIDE
    const native = () => [...document.querySelectorAll('ytd-guide-section-renderer, ytd-guide-entry-renderer')].map((el) => [el, el.nextElementSibling === null ? null : el.nextElementSibling.tagName, el.getAttribute('hidden'), el.getAttribute('style')])
    const before = native()
    const w = world(stateWith())
    live.push(w)
    await w.mod.start(w.ctx)
    await settle()
    part(w, 'collapse')!.click()
    await settle()
    const after = native()
    expect(after.map(([el, , hidden, style]) => [el, hidden, style])).toEqual(before.map(([el, , hidden, style]) => [el, hidden, style]))
  })
})

// ------------------------------------------------------------------ gear: settings inside the bar

describe('gear: bar settings', () => {
  it('discreet gear in the header opens the three positions and only favorites, current values checked', async () => {
    const w = await go(stateWith({}, { only_favorites: false }))
    expect(part(w, 'settings')).toBeNull()
    const gear = part(w, 'gear')!
    expect(gear.getAttribute('aria-label')).toBe(t('sidebar', 'settings'))
    expect(gear.getAttribute('aria-expanded')).toBe('false')
    gear.click()
    await settle()
    const panel = part(w, 'settings')!
    const radios = [...panel.querySelectorAll<HTMLInputElement>('input[type="radio"]')]
    expect(radios.map((r) => r.value)).toEqual(['left', 'right', 'off'])
    expect(radios.find((r) => r.checked)?.value).toBe('left')
    expect(panel.textContent).toContain(t('sidebar', 'pos_left'))
    expect(panel.textContent).toContain(t('sidebar', 'pos_right'))
    expect(panel.textContent).toContain(t('sidebar', 'pos_off'))
    expect(panel.querySelector<HTMLInputElement>('input[type="checkbox"]')!.checked).toBe(false)
    expect(part(w, 'gear')!.getAttribute('aria-expanded')).toBe('true')
  })

  it('choosing the dock writes prefs.set and moves the bar right away, without a reload', async () => {
    const w = await go()
    part(w, 'gear')!.click()
    await settle()
    mouse(part(w, 'settings')!.querySelector<HTMLInputElement>('input[value="right"]')!)
    await settle()
    expect(w.sent.filter(([type]) => type === 'prefs.set')).toEqual([['prefs.set', { bar_position: 'right' }]])
    expect(document.querySelectorAll('tube-dock')).toHaveLength(1)
    expect(document.querySelectorAll('tube-guide-section')).toHaveLength(0)
  })

  it('only favorites from the gear', async () => {
    const w = await go()
    part(w, 'gear')!.click()
    await settle()
    part(w, 'settings')!.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click()
    await settle()
    expect(w.sent.filter(([type]) => type === 'prefs.set')).toEqual([['prefs.set', { only_favorites: true }]])
    expect(keys(w)).toEqual(['t:favorites', 'f:f_tech', 'f:f_jazz'])
  })

  it.each([
    ['Hermes not answering', { code: 'ext_endpoint_down', message: 'down', reason: 'reconnect_needed' }, 'save_failed_unreachable'],
    ['HermesTube absent in that Hermes', { code: 'not_found', message: 'Plugin not found', reason: 'plugin_absent' }, 'save_failed_plugin_absent'],
    ['this browser not paired (or disconnected)', { code: 'unauthorized', message: 'invalid token' }, 'save_failed_unpaired'],
    ['anything else', { code: 'invalid', message: 'bad value' }, 'save_failed']
  ])('a failed save says why: %s', async (_name, error, key) => {
    const w = await go(stateWith(), { 'prefs.set': () => ({ ok: false, error }) as Envelope<unknown> })
    part(w, 'gear')!.click()
    await settle()
    mouse(part(w, 'settings')!.querySelector<HTMLInputElement>('input[value="off"]')!)
    await settle()
    expect(part(w, 'settings-status')!.textContent).toBe(t('sidebar', key))
  })

  it('Hermes ships a newer extension: a notice with Update in the bar; the click asks for the update page', async () => {
    const w = await go({ ...stateWith(), extension_version: '9.0.0' })
    const note = part(w, 'update-note')!
    expect(note.textContent).toContain(t('sidebar', 'update_available', { version: '9.0.0' }))
    expect(w.sent.filter(([type]) => type === 'update.open')).toEqual([])
    mouse(part(w, 'update')!)
    await settle()
    expect(w.sent.filter(([type]) => type === 'update.open')).toEqual([['update.open', {}]])
  })

  it('the same version (or none): no notice', async () => {
    const w = await go({ ...stateWith(), extension_version: chrome.runtime.getManifest().version })
    expect(part(w, 'update-note')).toBeNull()
    const w2 = await go(stateWith())
    expect(part(w2, 'update-note')).toBeNull()
  })

  it('the three failures read differently, and none says "Check that Hermes is open" when Hermes answered', () => {
    for (const lang of ['en', 'pt-BR'] as const) {
      setLanguage(lang)
      const texts = ['save_failed_unreachable', 'save_failed_plugin_absent', 'save_failed_unpaired'].map((k) => t('sidebar', k))
      expect(new Set(texts).size).toBe(3)
      const pop = ['bar_error_unreachable', 'bar_error_plugin_absent', 'bar_error_unpaired'].map((k) => t('popup', k))
      expect(new Set(pop).size).toBe(3)
    }
    setLanguage('en')
    expect(t('sidebar', 'save_failed_plugin_absent')).not.toMatch(/open/i)
    expect(t('sidebar', 'save_failed_unpaired')).not.toMatch(/Hermes is open/i)
  })

  it('a save that fails says so and keeps the bar where it was', async () => {
    const w = await go(stateWith(), { 'prefs.set': () => ({ ok: false, error: { code: 'ext_endpoint_down', message: 'down' } }) as Envelope<unknown> })
    part(w, 'gear')!.click()
    await settle()
    mouse(part(w, 'settings')!.querySelector<HTMLInputElement>('input[value="off"]')!)
    await settle()
    // Hermes not answering: said as such (not the generic line)
    expect(part(w, 'settings-status')!.textContent).toBe(t('sidebar', 'save_failed_unreachable'))
    expect(document.querySelectorAll('tube-guide-section')).toHaveLength(1)
    expect(part(w, 'settings')!.querySelector<HTMLInputElement>('input[value="left"]')!.checked).toBe(true)
  })

  it('a synthetic click (not from the person) writes nothing', async () => {
    const w = await go(stateWith(), undefined, { trusted: false })
    part(w, 'gear')!.click()
    await settle()
    mouse(part(w, 'settings')!.querySelector<HTMLInputElement>('input[value="off"]')!)
    part(w, 'settings')!.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click()
    await settle()
    expect(w.sent.filter(([type]) => type === 'prefs.set')).toEqual([])
    expect(document.querySelectorAll('tube-guide-section')).toHaveLength(1)
  })

  it('keyboard: an arrow key only picks a position; Enter applies it, and the focus stays on it in the new place', async () => {
    const w = await go()
    part(w, 'gear')!.click()
    await settle()
    // what the browser does on an arrow key in a radio group: the key, then a click that checks the next radio
    const arrow = (from: HTMLInputElement, to: HTMLInputElement) => {
      from.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true, cancelable: true }))
      to.focus()
      to.click()
    }
    const radio = (v: string) => part(w, 'settings')!.querySelector<HTMLInputElement>(`input[value="${v}"]`)!
    radio('left').focus()
    arrow(radio('left'), radio('off'))
    await settle()
    arrow(radio('off'), radio('right'))
    await settle()
    expect(w.sent.filter(([type]) => type === 'prefs.set')).toEqual([])
    expect(document.querySelectorAll('tube-guide-section')).toHaveLength(1)
    // the picked one stays picked while the bar redraws, and the focus stays on it
    expect(part(w, 'settings')!.querySelector<HTMLInputElement>('input[value="right"]')!.checked).toBe(true)
    expect(w.roots.section.activeElement).toBe(part(w, 'settings')!.querySelector('input[value="right"]'))
    expect(part(w, 'settings')!.textContent).toContain(t('sidebar', 'pos_enter_hint'))
    part(w, 'settings')!.querySelector<HTMLInputElement>('input[value="right"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true }))
    await settle()
    expect(w.sent.filter(([type]) => type === 'prefs.set')).toEqual([['prefs.set', { bar_position: 'right' }]])
    expect(document.querySelectorAll('tube-dock')).toHaveLength(1)
    // the dock is open with the settings, and the focus is on the position just chosen
    const dock = w.roots.dock
    expect(dock.querySelector('[data-part="settings"]')).not.toBeNull()
    expect(dock.activeElement).toBe(dock.querySelector('input[value="right"]'))
  })

  it('keyboard: Escape drops a picked position that was not applied', async () => {
    const w = await go()
    part(w, 'gear')!.click()
    await settle()
    const left = part(w, 'settings')!.querySelector<HTMLInputElement>('input[value="left"]')!
    left.focus()
    left.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, composed: true, cancelable: true }))
    const off = part(w, 'settings')!.querySelector<HTMLInputElement>('input[value="off"]')!
    off.focus()
    off.click()
    await settle()
    expect(w.sent.filter(([type]) => type === 'prefs.set')).toEqual([])
    expect(part(w, 'settings')!.querySelector<HTMLInputElement>('input[value="off"]')!.checked).toBe(true)
    off.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true }))
    await settle()
    expect(w.sent.filter(([type]) => type === 'prefs.set')).toEqual([])
    part(w, 'gear')!.click()
    await settle()
    expect(part(w, 'settings')!.querySelector<HTMLInputElement>('input[value="left"]')!.checked).toBe(true)
  })

  it('a synthetic Enter on a picked position writes nothing', async () => {
    const w = await go(stateWith(), undefined, { trusted: false })
    part(w, 'gear')!.click()
    await settle()
    const off = part(w, 'settings')!.querySelector<HTMLInputElement>('input[value="off"]')!
    off.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true, cancelable: true }))
    off.click()
    off.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true }))
    await settle()
    expect(w.sent.filter(([type]) => type === 'prefs.set')).toEqual([])
    expect(document.querySelectorAll('tube-guide-section')).toHaveLength(1)
  })

  it('Escape closes the settings and gives the focus back to the gear', async () => {
    const w = await go()
    part(w, 'gear')!.click()
    await settle()
    const radio = part(w, 'settings')!.querySelector<HTMLInputElement>('input[value="left"]')!
    radio.focus()
    radio.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true }))
    await settle()
    expect(part(w, 'settings')).toBeNull()
    expect(w.roots.section.activeElement).toBe(part(w, 'gear'))
  })
})

// ------------------------------------------------------------------ only favorites

describe('only favorites', () => {
  it('pure filter: favorite folders with everything inside, the Favorites tab, counters follow', () => {
    const v = favoritesView(normalizeState(stateWith()), true)
    expect(v.data.tabs.map((x) => x.id)).toEqual(['favorites'])
    expect(v.data.folders.map((f) => f.folder_id)).toEqual(['f_tech', 'f_rust', 'f_jazz'])
    // Jazz's parent is not a favorite: Jazz becomes a root of the narrowed tree
    expect(v.data.folders.find((f) => f.folder_id === 'f_jazz')!.parent_id).toBeNull()
    // favorite tab 3 + favorite roots 6 (Tech, Rust inside) + 2 (Jazz), never more than all new
    expect(v.data.total).toBe(11)
    expect(v.empty).toBe(false)
    expect(favoritesView(normalizeState(stateWith()), false).data).toEqual(normalizeState(stateWith()))
  })

  it('in the bar: the rest disappears and the header total follows', async () => {
    const w = await go(stateWith({}, { only_favorites: true }))
    expect(keys(w)).toEqual(['t:favorites', 'f:f_tech', 'f:f_jazz'])
    expect(total(w)).toBe('11')
    w.roots.section.querySelector<HTMLElement>('[data-key="f:f_tech"] [data-part="toggle"]')!.click()
    await settle()
    expect(keys(w)).toEqual(['t:favorites', 'f:f_tech', 'f:f_rust', 'f:f_jazz'])
  })

  it('a change from Hermes switches the filter on and off without a reload', async () => {
    const w = await go()
    expect(keys(w)).toContain('f:f_news')
    w.emit(stateWith({}, { only_favorites: true, updated_at: 1762700100 }))
    await settle()
    expect(keys(w)).not.toContain('f:f_news')
    w.emit(stateWith({}, { only_favorites: false, updated_at: 1762700200 }))
    await settle()
    expect(keys(w)).toContain('f:f_news')
  })

  it('no favorite folder at all: an empty state that says what to do, with a way back to everything', async () => {
    const noFavs = FOLDERS.map((f) => ({ ...f, favorite: false }))
    const w = await go(stateWith({ folders: noFavs }, { only_favorites: true }))
    const empty = part(w, 'fav-empty')!
    expect(empty.textContent).toContain(t('sidebar', 'fav_empty'))
    expect(empty.textContent).toContain(t('sidebar', 'fav_empty_hint'))
    empty.querySelector<HTMLButtonElement>('button')!.click()
    await settle()
    expect(w.sent.filter(([type]) => type === 'prefs.set')).toEqual([['prefs.set', { only_favorites: false }]])
    expect(keys(w)).toContain('f:f_news')
  })

  it("the header total is Hermes's count of distinct new videos when it sends one (a starred channel inside a starred folder counts once)", async () => {
    // Tech (starred) has 4 new; a starred channel inside it has 2 of them: the Favorites tab says 2, Hermes says 4
    const folders: ExtState['folders'] = [
      { folder_id: 'f_tech', name: 'Tech', count: 4, parent_id: null, favorite: true, sort: 0 },
      { folder_id: 'f_news', name: 'News', count: 5, parent_id: null, favorite: false, sort: 1 }
    ]
    const tabs = [
      { tab_id: 'all-new', name: 'Tudo novo', count: 9, icon: null },
      { tab_id: 'favorites', name: 'Favoritos', count: 2, icon: null }
    ]
    const withTotal = stateWith({ new_total: 9, tabs, folders, favorites_new_total: 4 }, { only_favorites: true })
    expect(favoritesView(normalizeState(withTotal), true).data.total).toBe(4)
    const w = await go(withTotal)
    expect(total(w)).toBe('4')
    // a plugin that does not send it yet: the bar's own count, as before
    const older = stateWith({ new_total: 9, tabs, folders }, { only_favorites: true })
    expect(favoritesView(normalizeState(older), true).data.total).toBe(6)
    // the filter off: the general total, whatever the favorites count says
    expect(favoritesView(normalizeState(withTotal), false).data.total).toBe(9)
    // a broken value is ignored
    expect(favoritesView(normalizeState({ ...older, favorites_new_total: -3 }), true).data.total).toBe(6)
    expect(favoritesView(normalizeState({ ...older, favorites_new_total: 'x' as unknown as number }), true).data.total).toBe(6)
  })

  it('folders without the favorite field (older plugin) count as not favorite', () => {
    const old = stateWith({ folders: FOLDERS.map(({ favorite: _f, sort: _s, ...rest }) => rest) })
    const v = favoritesView(normalizeState(old), true)
    expect(v.data.folders).toEqual([])
    expect(v.empty).toBe(true)
  })
})

// ------------------------------------------------------------------ texts

describe('texts', () => {
  const NEW_KEYS = ['settings', 'settings_title', 'pos_left', 'pos_right', 'pos_off', 'only_favorites', 'off_note', 'saving', 'save_failed', 'fav_empty', 'fav_empty_hint', 'show_all', 'open_bar', 'close_bar']
  it('new sidebar texts exist in en and pt-BR, same keys, no dashes as punctuation', () => {
    const en = catalog('en', 'sidebar')
    const pt = catalog('pt-BR', 'sidebar')
    expect(Object.keys(pt).sort()).toEqual(Object.keys(en).sort())
    for (const k of NEW_KEYS) {
      expect(en[k], k).toBeTruthy()
      expect(pt[k], k).toBeTruthy()
      for (const text of [en[k], pt[k]]) expect(text, k).not.toMatch(/[\u2013\u2014]/)
    }
  })

  it('the bar redraws its new texts in pt-BR', async () => {
    setLanguage('pt-BR')
    const w = await go(stateWith({ language: 'pt-BR' }))
    expect(part(w, 'gear')!.getAttribute('aria-label')).toBe(catalog('pt-BR', 'sidebar').settings)
  })
})
